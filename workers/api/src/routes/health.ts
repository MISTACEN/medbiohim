import { Hono } from "hono";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Env } from "../env";
import { ok, requestId } from "../lib/response";
import { gigachatConfigured, gigachatTransport } from "../lib/gigachat";
import { workersAiConfigured, workersAiModel } from "../lib/workers-ai";
import { storageProviderName } from "../lib/b2";
import { createServiceClient } from "../lib/supabase";
import { MISSING_TABLE } from "../lib/module-access-rules";

const health = new Hono<{ Bindings: Env }>();

/** Маркер сборки: по нему видно, доехал ли конкретный коммит до прода. */
export const API_REVISION = "2026-11-26-split";

/**
 * У-517: блок `modules` — здоровье разделов платформы (модульная карта, §2.2).
 *
 * У каждого модуля статус:
 * - `ok`       — настроено всё обязательное и необязательное, таблицы отвечают;
 * - `degraded` — раздел работает частично: не настроена необязательная
 *                зависимость (Redis-кэш, хранилище снимков, Telegram) или
 *                таблицу не удалось проверить (БД недоступна / нет прав);
 * - `missing`  — раздел не работает: нет обязательной зависимости
 *                (Supabase, AI-провайдер) или таблицы нет в схеме
 *                (миграция не применена — класс B-182).
 *
 * «Данные есть» проверяется head-запросом (`select count head:true`) сервисным
 * клиентом: без него RLS вернул бы ложный ноль. Без сервисного ключа проверка
 * данных не выполняется (`data: "unchecked"`), статус считается по конфигурации.
 * Результат проверки кэшируется в изоляте на минуту: health — публичный
 * маршрут, и опрашивать им БД на каждый запрос нельзя.
 * «Панель смонтирована» — сторона клиента; воркер её не видит.
 */
export type ModuleStatus = "ok" | "degraded" | "missing";

export type DependencyKey = "supabase" | "redis" | "storage" | "ai" | "telegram";

type TableProbe = "ok" | "missing" | "unavailable" | "unchecked";

type ModuleSpec = {
  title: string;
  /** Без любой из этих зависимостей раздел не работает — missing. */
  required: readonly DependencyKey[];
  /** Без любой из этих раздел работает частично — degraded. */
  optional?: readonly DependencyKey[];
  /** Таблицы, без которых раздел пуст: «данные есть» проверяется head-запросом. */
  tables?: readonly string[];
};

/** Список модулей и их зависимостей — по манифестам `src/modules/<id>/module.json`. */
const MODULES: Readonly<Record<string, ModuleSpec>> = {
  lectures: {
    title: "Лекции",
    required: ["supabase"],
    optional: ["redis"], // кэш каталога лекций — без него раздел работает, но медленнее
    tables: ["histology_lectures"],
  },
  tests: {
    title: "Тесты",
    required: ["supabase"],
    tables: ["tests", "questions"],
  },
  homework: {
    title: "Домашние задания",
    required: ["supabase"],
    optional: ["storage"], // вложения сдач — без хранилища раздел работает частично
    tables: ["homeworks", "homework_submissions"],
  },
  schedule: {
    title: "Расписание",
    required: ["supabase"],
    tables: ["schedule_entries", "subject_schedule_rules"],
  },
  workshop: {
    title: "Мастерская",
    required: ["supabase"],
    optional: ["storage"], // картинки работ — без хранилища раздел работает частично
    tables: ["workshop_items"],
  },
  notifications: {
    title: "Уведомления",
    required: ["supabase"],
    optional: ["telegram"], // Telegram — один из транспортов, без него только in-app
    tables: ["notifications"],
  },
  ai: {
    title: "AI-помощник",
    required: ["ai"],
  },
};

const PROBE_TIMEOUT_MS = 1500;
const MODULES_TTL_MS = 60_000;

function dependencies(env: Env): Record<DependencyKey, boolean> {
  return {
    supabase: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY),
    redis: Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN),
    storage: storageProviderName(env) !== "none",
    ai: Boolean(env.OPENAI_API_KEY) || workersAiConfigured(env) || gigachatConfigured(env),
    telegram: Boolean(
      env.TELEGRAM_INGEST_SECRET || env.TELEGRAM_WEBHOOK_SECRET || env.TELEGRAM_BOT_VERIFY_INGEST_URL
    ),
  };
}

async function probeTable(service: SupabaseClient, table: string): Promise<TableProbe> {
  try {
    const { error } = await service.from(table).select("*", { count: "exact", head: true }).limit(1);
    if (!error) return "ok";
    // PGRST205 / 42P01 — таблицы нет в схеме (миграция не применена).
    return MISSING_TABLE.has(String(error.code || "")) ? "missing" : "unavailable";
  } catch {
    return "unavailable";
  }
}

/** null — проверка данных невозможна (нет сервисного ключа). */
async function probeData(env: Env): Promise<Record<string, TableProbe> | null> {
  const service = createServiceClient(env);
  if (!service) return null;
  const tables = [...new Set(Object.values(MODULES).flatMap((spec) => spec.tables || []))];
  const timedOut = Symbol("timeout");
  const results = await Promise.race([
    Promise.all(tables.map(async (table) => [table, await probeTable(service, table)] as const)),
    new Promise<typeof timedOut>((resolve) => setTimeout(() => resolve(timedOut), PROBE_TIMEOUT_MS)),
  ]);
  if (results === timedOut) {
    return Object.fromEntries(tables.map((table) => [table, "unavailable" as const]));
  }
  return Object.fromEntries(results);
}

function moduleHealth(
  spec: ModuleSpec,
  deps: Record<DependencyKey, boolean>,
  probes: Record<string, TableProbe> | null
): { status: ModuleStatus; data: TableProbe; reason?: string } {
  const tables = spec.tables || [];
  const probed = probes ? tables.map((table) => probes[table] ?? "unavailable") : [];
  const data: TableProbe = !probes
    ? "unchecked"
    : probed.includes("missing")
      ? "missing"
      : probed.includes("unavailable")
        ? "unavailable"
        : "ok";

  const missingRequired = spec.required.find((dep) => !deps[dep]);
  if (missingRequired) return { status: "missing", data, reason: `not_configured:${missingRequired}` };
  const missingTable = tables.find((table) => probes?.[table] === "missing");
  if (missingTable) return { status: "missing", data, reason: `table_missing:${missingTable}` };
  const unavailableTable = tables.find((table) => probes?.[table] === "unavailable");
  if (unavailableTable) return { status: "degraded", data, reason: `table_unavailable:${unavailableTable}` };
  const missingOptional = (spec.optional || []).find((dep) => !deps[dep]);
  if (missingOptional) return { status: "degraded", data, reason: `not_configured:${missingOptional}` };
  return { status: "ok", data };
}

type ModulesHealth = Record<string, { status: ModuleStatus; data: TableProbe; reason?: string }>;

let modulesCache: { key: string; at: number; modules: ModulesHealth } | null = null;

async function modulesHealth(env: Env, deps: Record<DependencyKey, boolean>): Promise<ModulesHealth> {
  const key = `${env.SUPABASE_URL || ""}|${Object.entries(deps).map(([id, on]) => `${id}=${on ? 1 : 0}`).join(",")}`;
  const now = Date.now();
  if (modulesCache && modulesCache.key === key && now - modulesCache.at < MODULES_TTL_MS) {
    return modulesCache.modules;
  }
  const probes = await probeData(env);
  const modules: ModulesHealth = {};
  for (const [id, spec] of Object.entries(MODULES)) modules[id] = moduleHealth(spec, deps, probes);
  modulesCache = { key, at: now, modules };
  return modules;
}

async function payload(env: Env) {
  const rid = requestId();
  const deps = dependencies(env);
  return ok(
    {
      status: "ok",
      service: "medbiohim-api",
      revision: API_REVISION,
      mode: "production",
      env: env.APP_ENV || "production",
      time: new Date().toISOString(),
      supabaseConfigured: deps.supabase,
      redisConfigured: deps.redis,
      openaiConfigured: Boolean(env.OPENAI_API_KEY),
      // Хранилище снимков: без него загрузка «Своих препаратов» не работает.
      // Имя провайдера, а не ключи — секретов не раскрывает.
      storageProvider: storageProviderName(env),
      cloudflareAiConfigured: workersAiConfigured(env),
      cloudflareAiModel: workersAiModel(env),
      gigachatConfigured: gigachatConfigured(env),
      gigachatTransport: gigachatTransport(env),
      telegramIngestConfigured: deps.telegram,
      telegramIngestVerifier: env.TELEGRAM_INGEST_SECRET || env.TELEGRAM_WEBHOOK_SECRET
        ? "local"
        : env.TELEGRAM_BOT_VERIFY_INGEST_URL
          ? "bot"
          : "none",
      // У-517: ok / degraded / missing по каждому модулю (см. комментарий к MODULES).
      modules: await modulesHealth(env, deps),
    },
    rid
  );
}

health.get("/health", async (c) => c.json(await payload(c.env)));
health.get("/api/v1/health", async (c) => c.json(await payload(c.env)));
health.get("/api/v1", (c) =>
  c.json(
    ok({
      name: "medbiohim-api",
      version: "1.0.0",
      docs: "workers/api/README.md",
    })
  )
);
health.get("/api/v1/ping", (c) =>
  c.json(
    ok({
      pong: true,
      time: new Date().toISOString(),
      env: c.env.APP_ENV || "production",
    })
  )
);

export default health;
