/**
 * Централизованный доступ к разделам (концепция §5, Access Control).
 *
 * Три уровня проверки согласованы: навигация показывает только разрешённые
 * разделы (GET /access/my-modules), Worker отсекает закрытые маршруты
 * (moduleGate), RLS не отдаёт клиенту чужие разрешения и групповые правила.
 *
 * Правила разрешения (в порядке приоритета):
 *  1. admin — всегда всё;
 *  2. индивидуальный deny — запрет сильнее всего;
 *  3. индивидуальный allow;
 *  4. групповой deny;
 *  5. групповой allow;
 *  6. режим раздела по умолчанию: open — всем, restricted — никому без выдачи.
 *
 * Просроченные записи (expires_at < now) не учитываются. Если таблиц ещё нет
 * (миграция не применена), доступ открывается (fail-open): закрыть весь сайт
 * из-за отсутствующей миграции нельзя; решение сознательное и задокументировано
 * в MODULAR_MIGRATION_HANDOFF.md.
 */
import type { Context, Next } from "hono";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Env } from "../env";
import type { AuthVariables } from "../middleware/auth";
import { createServiceClient } from "./supabase";
import { fail, requestId } from "./response";
import {
  accessCacheEnabled,
  accessCacheKey,
  moduleAccessVersion,
  readAccessCache,
  writeAccessCache,
} from "./module-access-cache";
import {
  MISSING_TABLE,
  isExpired,
  resolveAccess,
  type EffectiveAccess,
  type GrantRow,
  type ModuleRow,
} from "./module-access-rules";

export { pickGrantMode, resolveAccess } from "./module-access-rules";
export type { GrantMode, GrantRow, ModuleMode, ModuleRow, EffectiveAccess } from "./module-access-rules";

/**
 * Разделы, закрытые для преподавателя даже при обходе студенческой навигации.
 * Workshop — peer-sharing студентов; роль teacher в него не допускается (план §40).
 */
function groupByModule(rows: GrantRow[]): Record<string, GrantRow[]> {
  const map: Record<string, GrantRow[]> = {};
  for (const row of rows) {
    const key = String(row.module_key || "");
    if (!key) continue;
    (map[key] ||= []).push(row);
  }
  return map;
}

/** Реестр разделов. missing = true, если миграция ещё не применена. */
export async function loadModuleRegistry(db: any): Promise<{
  modules: ModuleRow[];
  missing: boolean;
}> {
  const { data, error } = await db
    .from("app_modules")
    .select("key,title,sort_order,default_mode,is_active")
    .order("sort_order").limit(200);
  const code = String((error as any)?.code || "");
  if (MISSING_TABLE.has(code)) {
    console.warn("[module-access] app_modules is not migrated yet; fail-open");
    return { modules: [], missing: true };
  }
  if (error) throw error;
  return { modules: (data || []) as ModuleRow[], missing: false };
}

/** Группы пользователя по активному членству. */
export async function userGroupIds(db: any, userId: string): Promise<string[]> {
  const { data, error } = await db
    .from("group_memberships")
    .select("group_id")
    .eq("user_id", userId)
    .eq("is_active", true)
    .limit(100);
  if (error) throw error;
  const rows = (data || []) as Array<{ group_id?: unknown }>;
  return [...new Set(rows.map((row) => String(row.group_id || "")).filter(Boolean))];
}

/** Индивидуальные разрешения пользователя (только его строки). */
export async function userModuleGrants(db: any, userId: string): Promise<Record<string, GrantRow[]>> {
  const { data, error } = await db
    .from("user_module_access")
    .select("id,module_key,mode,expires_at")
    .eq("user_id", userId)
    .limit(500);
  if (error) throw error;
  return groupByModule(((data || []) as GrantRow[]).filter((row) => !isExpired(row)));
}

/** Групповые разрешения указанных групп. */
export async function groupModuleGrants(
  db: any,
  groupIds: readonly string[],
): Promise<Record<string, GrantRow[]>> {
  if (!groupIds.length) return {};
  // `.limit(20000)` — тот же класс дефекта, что B-039: строки сверх потолка
  // отбрасывались молча, и часть групповых разрешений исчезала. Читаем
  // страницами до короткой; предохранитель от бесконечного цикла — 20 страниц.
  const PAGE = 1000;
  const rows: GrantRow[] = [];
  for (let page = 0; page < 20; page += 1) {
    let query: any = db
      .from("group_module_access")
      .select("id,group_id,module_key,mode,expires_at")
      .in("group_id", [...groupIds] as string[]);
    const canPage = typeof query.range === "function";
    if (canPage && typeof query.order === "function") query = query.order("id", { ascending: true });
    if (canPage) query = query.range(page * PAGE, page * PAGE + PAGE - 1);
    const { data, error } = await query;
    if (error) throw error;
    const batch = (data || []) as GrantRow[];
    rows.push(...batch);
    if (!canPage || batch.length < PAGE) break;
  }
  return groupByModule(rows.filter((row) => !isExpired(row)));
}

type AccessSources = {
  service: SupabaseClient;
  registry: Promise<{ modules: ModuleRow[]; missing: boolean }>;
  ownGroupIds: Promise<string[]>;
  userGrants: Promise<Record<string, GrantRow[]>>;
};

/**
 * Оптимизация moduleGate: независимые чтения доступа (реестр, группы, личные
 * гранты) стартуют сразу, не дожидаясь ответа о ролях. Для admin/teacher их
 * результат не нужен — вызывающий код гасит возможную ошибку этих промисов,
 * чтобы не было unhandled rejection (а сами чтения не блокируют ответ).
 */
function startAccessSources(env: Env, userId: string): AccessSources | null {
  const service = createServiceClient(env);
  if (!service) return null;
  return {
    service,
    registry: loadModuleRegistry(service),
    ownGroupIds: userGroupIds(service, userId),
    userGrants: userModuleGrants(service, userId),
  };
}

function adminAccess(): EffectiveAccess & { modules: ModuleRow[] } {
  const allowed = new Set<string>(["*"]);
  return { allowed, granted: allowed, denied: new Set(), resolved: true, modules: [] };
}

async function finishEffectiveModuleAccess(
  roles: readonly string[],
  extraGroupIds: readonly string[],
  sources: AccessSources | null,
): Promise<EffectiveAccess & { modules: ModuleRow[] }> {
  if (roles.includes("admin")) return adminAccess();
  if (!sources) {
    // Service-ключ не сконфигурирован: разделы не вычислить — открываем (fail-open).
    console.warn("[module-access] service client unavailable; fail-open");
    const allowed = new Set<string>(["*"]);
    return { allowed, granted: new Set<string>(), denied: new Set<string>(), resolved: false, modules: [] };
  }
  // QA54-SLOW-API: реестр, группы и личные гранты не зависят друг от друга —
  // читаем их одним раундом; групповые гранты уже зависят от списка групп.
  const [registry, ownGroupIds, userGrants] = await Promise.all([
    sources.registry,
    sources.ownGroupIds,
    sources.userGrants,
  ]);
  if (registry.missing) {
    return {
      allowed: new Set<string>(["*"]),
      granted: new Set<string>(),
      denied: new Set<string>(),
      resolved: false,
      modules: [],
    };
  }
  const groupIds = [...new Set([...ownGroupIds, ...extraGroupIds])];
  const groupGrants = await groupModuleGrants(sources.service, groupIds);
  const access = resolveAccess(registry.modules, userGrants, groupGrants);
  return { ...access, modules: registry.modules };
}

function accessSourcesSafely(env: Env, userId: string): AccessSources | null {
  try {
    const sources = startAccessSources(env, userId);
    if (sources) {
      // Ошибка чтений обработается в finishEffectiveModuleAccess; для
      // admin/teacher промисы не ожидаются — гасим возможный unhandled rejection.
      for (const promise of [sources.registry, sources.ownGroupIds, sources.userGrants]) {
        void promise.catch(() => undefined);
      }
    }
    return sources;
  } catch {
    return null;
  }
}

/**
 * Эффективный доступ пользователя. `extraGroupIds` — группы, найденные вне
 * активного членства (например, прямые назначения преподавателю).
 */
export async function effectiveModuleAccess(
  env: Env,
  userId: string,
  roles: readonly string[],
  extraGroupIds: readonly string[] = [],
): Promise<EffectiveAccess & { modules: ModuleRow[] }> {
  if (roles.includes("admin")) return adminAccess();
  return finishEffectiveModuleAccess(roles, extraGroupIds, startAccessSources(env, userId));
}

type GateContext = Context<{ Bindings: Env; Variables: AuthVariables }>;

/**
 * Strict-режим (pack-218/29): MODULE_GATE_STRICT === "1" включает fail-closed
 * поведение moduleGate/teacherBlock. Распознаётся ТОЛЬКО строка "1"
 * (не "true" и не число) — чтобы нельзя было случайно включить режим,
 * задав непустое «правдоподобное» значение. Без флага поведение прежнее.
 */
export function isModuleGateStrict(env: Env): boolean {
  return env?.MODULE_GATE_STRICT === "1";
}

/** 503-ответ строгого режима: раздел не вычислить, а не «доступен всем». */
function gateUnavailable(c: GateContext, rid: string) {
  const { body, status } = fail(
    "MODULE_GATE_UNAVAILABLE",
    "Сервис контроля доступа временно недоступен. Попробуйте позже.",
    503,
    rid,
  );
  return c.json(body, status as 503);
}

/**
 * Промежуточный слой маршрута: пропускает только тех, кому открыт раздел.
 * Ставится после requireAuth. teacher проходит ТОЛЬКО в авторский preview
 * теста; все студенческие разделы для него закрыты (директива владельца:
 * платформа для студентов, кабинет учителя — временная замена официального
 * портала с ограниченным сценарием).
 */
export function moduleGate(
  moduleKey: string,
  options: { denyRoles?: readonly string[] } = {},
) {
  return async (c: GateContext, next: Next) => {
    const rid = requestId();
    const db = c.get("supabase");
    const userId = c.get("user").id;
    try {
      // W58-MODULEGATE-CACHE: при настроенном Upstash решение о доступе живёт в
      // кэше 30 с, и чтения доступа не стартуют, пока роли не прочитаны и кэш
      // не дал промах: попадание не открывает ни одной таблицы доступа.
      // Без Redis — прежний параллельный старт (роли и чтения одним раундом).
      const cacheOn = accessCacheEnabled(c.env);
      const sources = cacheOn ? null : accessSourcesSafely(c.env, userId);
      const version = cacheOn ? moduleAccessVersion(c.env) : Promise.resolve(0);
      const { data, error } = await db
        .from("user_roles")
        .select("roles(code)")
        .eq("user_id", userId)
        .limit(25);
      if (error) throw error;
      const roles = (data || []).map((row: any) =>
        String((Array.isArray(row.roles) ? row.roles[0] : row.roles)?.code || "").toLowerCase(),
      ).filter(Boolean);
      if (roles.includes("admin")) return next();
      // Директива владельца 2026-11-07: кабинет преподавателя — временная
      // замена официального портала с жёстко ограниченным сценарием (свой
      // тест: создать/пройти/проверить/статистика группы). Студенческие
      // разделы ему закрыты — единственное исключение: авторский preview
      // теста (/tests/preview/:id), чтобы проверить тест глазами студента.
      if (roles.includes("teacher")) {
        const isAuthorPreview =
          moduleKey === "subjects" && /\/tests\/preview\//.test(c.req.path);
        if (isAuthorPreview) return next();
        const { body, status } = fail(
          "MODULE_FORBIDDEN",
          "Кабинет преподавателя ограничен: студенческие разделы недоступны.",
          403,
          rid,
        );
        return c.json(body, status as 403);
      }
      // denyRoles применяется после специализированных веток выше: сегодня
      // единственный вызывающий (workshop) уже закрыт teacher-веткой, поэтому
      // исходы не меняются, но опция больше не игнорируется молча.
      const denied = (options.denyRoles ?? []).find((role) => roles.includes(role));
      if (denied) {
        const { body, status } = fail(
          "MODULE_FORBIDDEN",
          `Модуль недоступен для роли: ${denied}.`,
          403,
          rid,
        );
        return c.json(body, status as 403);
      }
      // Ключ: версия инвалидатора (читается параллельно с ролями), userId и роли.
      const cacheKey = cacheOn ? accessCacheKey(await version, userId, roles) : null;
      const cached = cacheKey ? await readAccessCache(c.env, cacheKey) : null;
      let access: EffectiveAccess;
      if (cached) {
        access = {
          allowed: new Set(cached.allowed),
          granted: new Set(cached.granted),
          denied: new Set(cached.denied),
          resolved: true,
        };
      } else {
        access = await finishEffectiveModuleAccess(roles, [], sources ?? accessSourcesSafely(c.env, userId));
        // fail-open (resolved:false) не кэшируем: сбой не должен закрепиться на TTL.
        if (cacheKey && access.resolved) {
          const write = writeAccessCache(c.env, cacheKey, {
            allowed: [...access.allowed],
            granted: [...access.granted],
            denied: [...access.denied],
          });
          try {
            c.executionCtx.waitUntil(write);
          } catch {
            await write; // вне Worker (тесты) ExecutionContext нет — ждём один SET
          }
        }
      }
      // Strict-режим: если доступ вычислить не удалось (service-клиент не
      // сконфигурирован или реестр не мигрирован) — не открываем раздел всем
      // (allowed={"*"}), а отвечаем 503 MODULE_GATE_UNAVAILABLE.
      if (isModuleGateStrict(c.env) && !access.resolved) return gateUnavailable(c, rid);
      if (access.allowed.has("*") || access.allowed.has(moduleKey)) return next();
      const { body, status } = fail(
        "MODULE_FORBIDDEN",
        "Раздел не открыт для вашей учётной записи. Попросите администратора выдать доступ.",
        403,
        rid,
      );
      return c.json(body, status as 403);
    } catch (gateError) {
      // БД недоступна: по умолчанию не блокируем весь сайт (fail-open), но
      // фиксируем инцидент. В строгом режиме (MODULE_GATE_STRICT=1) — 503.
      console.error("[module-access:gate]", moduleKey, gateError);
      if (isModuleGateStrict(c.env)) return gateUnavailable(c, rid);
      return next();
    }
  };
}

/**
 * Жёсткий блок студенческих разделов для teacher (не admin). Отличие от
 * moduleGate: не трогает доступ студентов/модераторов вообще — только
 * пересчитывает роли и запрещает учителю студенческий контент. Навешивается
 * на маршруты, которые остались без gatedModule (dashboard, ДЗ, планировщик и
 * т.д.): директива владельца — «преподаватель работает только в кабинете и
 * ничего студенческого не видит».
 */
export function teacherBlock() {
  return async (c: GateContext, next: Next) => {
    const rid = requestId();
    const db = c.get("supabase");
    try {
      const { data, error } = await db
        .from("user_roles")
        .select("roles(code)")
        .eq("user_id", c.get("user").id)
        .limit(25);
      if (error) throw error;
      const roles = (data || []).map((row: any) =>
        String((Array.isArray(row.roles) ? row.roles[0] : row.roles)?.code || "").toLowerCase(),
      ).filter(Boolean);
      if (roles.includes("admin") || !roles.includes("teacher")) return next();
      const { body, status } = fail(
        "TEACHER_STUDENT_AREA",
        "Рабочее место преподавателя: студенческие разделы недоступны.",
        403,
        rid,
      );
      return c.json(body, status as 403);
    } catch (blockError) {
      // По умолчанию fail-open (см. moduleGate); в строгом режиме — 503.
      console.error("[module-access:teacher-block]", blockError);
      if (isModuleGateStrict(c.env)) return gateUnavailable(c, rid);
      return next();
    }
  };
}
