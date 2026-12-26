/**
 * Попытки коллоквиума на сервере (P-72 / Ф5-01).
 *
 * Раньше `POST /grade` только считал вердикт и отвечал, а прогресс жил в
 * localStorage: после перезагрузки или на втором устройстве история терялась.
 * Теперь проверка сохраняет попытку, а повторная доставка того же ответа не
 * создаёт дубль — уникальный индекс `(user_id, idempotency_key)` в миграции
 * `20261206180000_colloquium_attempts.sql`.
 *
 * Запись идёт сервисной ролью (RLS закрывает insert для `authenticated`),
 * чтение — своя история пользователя; чужой `user_id` подставить нельзя.
 *
 * Хранилище вынесено в тип `AttemptStore`: тесты подставляют фикстуру и не
 * поднимают Supabase.
 */
import { Hono } from "hono";
import type { Env } from "../../env.ts";
import { ok, fail, normalizeRequestId } from "../../lib/response.ts";
import { createServiceClient } from "../../lib/supabase.ts";
import type { AuthVariables } from "../../middleware/auth.ts";
import { MAX_TRANSCRIPT } from "./shared.ts";

export type AttemptKind = "question" | "task";
export type AttemptVerdict = "pass" | "partial" | "fail";

export type AttemptInput = {
  userId: string;
  questionId: number;
  kind: AttemptKind;
  transcript: string;
  verdict: AttemptVerdict;
  /** 0..1, как в таблице; клиент присылает 0..100 — нормализуем. */
  score: number | null;
  provider: string;
  idempotencyKey: string;
};

export type AttemptRecord = {
  id: string;
  questionId: number;
  kind: AttemptKind;
  transcript: string;
  verdict: AttemptVerdict;
  score: number | null;
  provider: string;
  idempotencyKey: string;
  createdAt: string;
};

export type AttemptListQuery = {
  limit: number;
  kind?: AttemptKind;
  questionId?: number;
};

export type AttemptStore = {
  /** Идемпотентная запись: тот же ключ возвращает существующую попытку. */
  save(input: AttemptInput): Promise<{ attempt: AttemptRecord; deduplicated: boolean }>;
  /** Своя история: новые сверху. */
  list(userId: string, query: AttemptListQuery): Promise<AttemptRecord[]>;
};

type SupabaseError = { code?: string; message?: string } | null;

function isMissingTable(error: SupabaseError): boolean {
  if (!error) return false;
  const code = String(error.code || "");
  const message = String(error.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    message.includes("does not exist") ||
    message.includes("could not find the table")
  );
}

function isDuplicate(error: SupabaseError): boolean {
  if (!error) return false;
  const code = String(error.code || "");
  const message = String(error.message || "").toLowerCase();
  return code === "23505" || message.includes("duplicate key") || message.includes("unique constraint");
}

type Row = Record<string, unknown>;

function toRecord(row: Row): AttemptRecord {
  return {
    id: String(row.id ?? ""),
    questionId: Number(row.question_id ?? 0),
    kind: row.kind === "task" ? "task" : "question",
    transcript: String(row.transcript ?? ""),
    verdict: row.verdict === "pass" || row.verdict === "partial" ? row.verdict : "fail",
    score: row.score === null || row.score === undefined ? null : Number(row.score),
    provider: String(row.provider ?? "rules"),
    idempotencyKey: String(row.idempotency_key ?? ""),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

/** Supabase-хранилище: единственное место, где попытка пишется в БД. */
function supabaseStore(env: Env): AttemptStore | null {
  const client = createServiceClient(env);
  if (!client) return null;
  return {
    async save(input) {
      const inserted = await client
        .from("colloquium_attempts")
        .insert({
          user_id: input.userId,
          question_id: input.questionId,
          kind: input.kind,
          transcript: input.transcript,
          verdict: input.verdict,
          score: input.score,
          provider: input.provider,
          idempotency_key: input.idempotencyKey,
        })
        .select("*")
        .single();

      if (!inserted.error && inserted.data) {
        return { attempt: toRecord(inserted.data as Row), deduplicated: false };
      }

      if (isDuplicate(inserted.error)) {
        // Повторная доставка: отдаём уже сохранённую попытку, а не 409.
        const existing = await client
          .from("colloquium_attempts")
          .select("*")
          .eq("user_id", input.userId)
          .eq("idempotency_key", input.idempotencyKey)
          .maybeSingle();
        if (existing.data) {
          return { attempt: toRecord(existing.data as Row), deduplicated: true };
        }
      }
      throw inserted.error ?? new Error("attempt insert failed");
    },

    async list(userId, query) {
      let builder = client
        .from("colloquium_attempts")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(query.limit);
      if (query.kind) builder = builder.eq("kind", query.kind);
      if (query.questionId) builder = builder.eq("question_id", query.questionId);
      const result = await builder;
      if (result.error) throw result.error;
      return (result.data ?? []).map((row) => toRecord(row as Row));
    },
  };
}

/**
 * Детерминированный ключ, если клиент его не прислал: одинаковый ответ на тот
 * же вопрос получает один ключ и не плодит дубли при двойном клике.
 */
function fallbackKey(input: Omit<AttemptInput, "idempotencyKey">): string {
  let hash = 0x811c9dc5;
  const text = `${input.kind}|${input.questionId}|${input.transcript}`;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `auto:${hash.toString(16)}`;
}

const KEY_PATTERN = /^[A-Za-z0-9._:-]{1,160}$/;

export type AttemptsDeps = {
  /** Подмена хранилища в тестах. */
  store?: AttemptStore;
  /** Готовый auth-middleware родителя; по умолчанию — ленивый `requireAuth`. */
  auth?: (c: any, next: any) => Promise<Response | void>;
};

function isKind(value: unknown): value is AttemptKind {
  return value === "question" || value === "task";
}

function isVerdict(value: unknown): value is AttemptVerdict {
  return value === "pass" || value === "partial" || value === "fail";
}

/**
 * Guard по умолчанию: `requireAuth` подгружается лениво, чтобы граф импортов
 * модуля не тянул Supabase при статическом разборе. Родительский роутер тоже
 * ставит auth на весь раздел — здесь проверка объявлена явно, чтобы файл
 * маршрута нельзя было смонтировать без защиты.
 */
async function defaultGuard(c: any, next: any) {
  const { requireAuth } = await import("../../middleware/auth.ts");
  return requireAuth(c, next);
}

export function createAttemptsRouter(deps: AttemptsDeps = {}): Hono<{
  Bindings: Env;
  Variables: AuthVariables;
}> {
  const router = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
  router.use("*", deps.auth ?? defaultGuard);

  /** POST /colloquium/attempts — сохранить проверенную попытку. */
  router.post("/attempts", async (c) => {
    const rid = normalizeRequestId(c.req.header("x-request-id"));
    const user = c.get("user");
    if (!user?.id) {
      const { body, status } = fail("UNAUTHORIZED", "Требуется авторизация", 401, rid);
      return c.json(body, status as 401);
    }

    let raw: unknown = null;
    try {
      raw = await c.req.json();
    } catch {
      raw = null;
    }
    const body = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};

    const questionId = Number(body.questionId);
    if (!Number.isInteger(questionId) || questionId <= 0 || questionId > 100_000) {
      const { body: payload, status } = fail("VALIDATION", "Некорректный номер вопроса", 422, rid);
      return c.json(payload, status as 422);
    }
    const kindRaw = String(body.kind ?? "question").trim().toLowerCase();
    if (!isKind(kindRaw)) {
      const { body: payload, status } = fail("VALIDATION", "kind должен быть question или task", 422, rid);
      return c.json(payload, status as 422);
    }
    const verdict = String(body.verdict ?? "").trim().toLowerCase();
    if (!isVerdict(verdict)) {
      const { body: payload, status } = fail("VALIDATION", "verdict должен быть pass, partial или fail", 422, rid);
      return c.json(payload, status as 422);
    }
    const transcript = String(body.transcript ?? "").trim().slice(0, MAX_TRANSCRIPT);
    if (!transcript) {
      const { body: payload, status } = fail("VALIDATION", "Пустой ответ: сохранять нечего", 422, rid);
      return c.json(payload, status as 422);
    }

    const rawScore = body.score === undefined || body.score === null ? null : Number(body.score);
    let score: number | null = null;
    if (rawScore !== null && Number.isFinite(rawScore)) {
      score = rawScore > 1 ? rawScore / 100 : rawScore;
      score = Math.max(0, Math.min(1, score));
    }

    const providerRaw = String(body.provider ?? "rules").trim().toLowerCase();
    const provider = providerRaw === "ai" ? "ai" : "rules";

    const providedKey = String(body.idempotencyKey ?? "").trim();
    if (providedKey && !KEY_PATTERN.test(providedKey)) {
      const { body: payload, status } = fail("VALIDATION", "Некорректный ключ идемпотентности", 422, rid);
      return c.json(payload, status as 422);
    }

    const base = {
      userId: String(user.id),
      questionId,
      kind: kindRaw,
      transcript,
      verdict,
      score,
      provider,
    } as Omit<AttemptInput, "idempotencyKey">;
    const input: AttemptInput = { ...base, idempotencyKey: providedKey || fallbackKey(base) };

    const store = deps.store ?? supabaseStore(c.env);
    if (!store) {
      const { body: payload, status } = fail("DB_UNAVAILABLE", "Сервис данных недоступен", 503, rid);
      return c.json(payload, status as 503);
    }

    try {
      const saved = await store.save(input);
      return c.json(ok({ attempt: saved.attempt, deduplicated: saved.deduplicated }, rid));
    } catch (error) {
      const notMigrated = isMissingTable(error as SupabaseError);
      if (!notMigrated) console.error("[colloquium:attempts]", (error as Error)?.message, rid);
      const { body: payload, status } = fail(
        notMigrated ? "NOT_MIGRATED" : "DB_UNAVAILABLE",
        notMigrated
          ? "Попытки коллоквиума ещё не подключены: нужна миграция"
          : "Не удалось сохранить попытку",
        503,
        rid,
      );
      return c.json(payload, status as 503);
    }
  });

  /** GET /colloquium/attempts — своя история; localStorage больше не источник. */
  router.get("/attempts", async (c) => {
    const rid = normalizeRequestId(c.req.header("x-request-id"));
    const user = c.get("user");
    if (!user?.id) {
      const { body, status } = fail("UNAUTHORIZED", "Требуется авторизация", 401, rid);
      return c.json(body, status as 401);
    }

    const rawLimit = Number(c.req.query("limit") ?? 50);
    const limit = Number.isInteger(rawLimit) ? Math.max(1, Math.min(200, rawLimit)) : 50;
    const kindRaw = String(c.req.query("kind") ?? "").trim().toLowerCase();
    if (kindRaw && !isKind(kindRaw)) {
      const { body: payload, status } = fail("VALIDATION", "kind должен быть question или task", 422, rid);
      return c.json(payload, status as 422);
    }
    const kindFilter: AttemptKind | undefined = isKind(kindRaw) ? kindRaw : undefined;
    const rawQuestion = c.req.query("questionId");
    const questionId = rawQuestion === undefined ? undefined : Number(rawQuestion);
    if (questionId !== undefined && (!Number.isInteger(questionId) || questionId <= 0)) {
      const { body: payload, status } = fail("VALIDATION", "Некорректный номер вопроса", 422, rid);
      return c.json(payload, status as 422);
    }

    const store = deps.store ?? supabaseStore(c.env);
    if (!store) {
      const { body: payload, status } = fail("DB_UNAVAILABLE", "Сервис данных недоступен", 503, rid);
      return c.json(payload, status as 503);
    }

    try {
      const attempts = await store.list(String(user.id), {
        limit,
        kind: kindFilter,
        questionId,
      });
      return c.json(ok({ attempts }, rid));
    } catch (error) {
      const notMigrated = isMissingTable(error as SupabaseError);
      if (!notMigrated) console.error("[colloquium:attempts:list]", (error as Error)?.message, rid);
      const { body: payload, status } = fail(
        notMigrated ? "NOT_MIGRATED" : "DB_UNAVAILABLE",
        notMigrated ? "Попытки коллоквиума ещё не подключены: нужна миграция" : "Не удалось загрузить историю",
        503,
        rid,
      );
      return c.json(payload, status as 503);
    }
  });

  return router;
}

export default createAttemptsRouter();
