/**
 * OS-AUTOMATION (этап 1, пак B) — API автоматизаций пользователя.
 *
 * Дизайн: docs/OS-AUTOMATION-DESIGN-2026-12-21.md (§5, §8).
 * Схема — database/migrations/20261222draft_automation_rules.sql (черновик,
 * НЕ применён). Маршрут НЕ зарегистрирован в src/index.ts: строку регистрации
 * добавляет координатор (см. отчёт пака / docs/OS-AUTOMATION-INCREMENT1-2026-12-22.md).
 *
 * Права:
 *  - личный раздел, requireAuth на каждом маршруте (moduleGate не нужен, как у
 *    notifications);
 *  - свои правила: чтение/правка/удаление только владелец (owner_id = user.id),
 *    чужой id отдаём 404 (не раскрываем существование);
 *  - scope ≠ self (group:<id> / student:<id>) — только teacher/admin; студент
 *    получает 403 FORBIDDEN;
 *  - admin видит все правила через RLS (аудит), но API правит только свои;
 *  - журнал automation_runs — только чтение своих строк, пишет движок.
 *
 * Валидация — чистая функция validateRule (lib/automation-rules.ts); таблицы
 * нет (42P01/PGRST205) → 503 DB_UNAVAILABLE, не 500.
 */
import { Hono } from "hono";
import type { Env } from "../env";
import type { AuthVariables } from "../middleware/auth";
import { requireAuth } from "../middleware/auth";
import { ok, fail, requestId } from "../lib/response";
import { callerRoles } from "../lib/permissions";
import {
  ACTIONS,
  HREF_WHITELIST,
  RULE_LIMIT_ACTIVE,
  TRIGGERS,
  USABLE_ACTIONS,
  USABLE_TRIGGERS,
  buildFacts,
  isMissingTableError,
  planActions,
  validateRule,
} from "../lib/automation-rules";

const automations = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const RULE_FIELDS =
  "id,owner_id,title,trigger,conditions,actions,scope,is_active,max_runs_per_day,disabled_reason,last_run_at,version,created_at,updated_at";
const RUN_FIELDS =
  "id,rule_id,owner_id,rule_version,trigger_code,object_type,object_id,dedupe_key,status,result,error,started_at,finished_at,created_at";

function sendError(c: any, rid: string, status: number, code: string, message: string, details?: unknown) {
  const { body } = fail(code, message, status, rid, details);
  return c.json(body, status as any);
}

function dbUnavailable(c: any, rid: string, error?: unknown) {
  const missing = error !== undefined && isMissingTableError(error);
  return sendError(
    c,
    rid,
    503,
    "DB_UNAVAILABLE",
    missing ? "Автоматизации недоступны: таблицы ещё не созданы" : "Автоматизации временно недоступны",
  );
}

function validationDetails(errors: string[]) {
  return {
    errors,
    allowed: {
      triggers: USABLE_TRIGGERS,
      actions: USABLE_ACTIONS,
      hrefs: [...HREF_WHITELIST],
      catalog: { triggers: Object.keys(TRIGGERS), actions: Object.keys(ACTIONS) },
    },
  };
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

async function hasElevatedRole(db: any, userId: string): Promise<boolean> {
  try {
    const roles = await callerRoles(db, userId);
    return roles.includes("teacher") || roles.includes("admin");
  } catch {
    return false; // fail-closed: сбой чтения ролей не даёт прав на чужой scope
  }
}

async function loadOwnRule(db: any, id: string, userId: string): Promise<any | null> {
  const { data, error } = await db
    .from("automation_rules")
    .select(RULE_FIELDS)
    .eq("id", id)
    .eq("owner_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data ?? null;
}

/** Свои правила + счётчик активных. */
automations.get("/", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase") as any;
  const user = c.get("user");
  try {
    const { data, error } = await db
      .from("automation_rules")
      .select(RULE_FIELDS)
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    const items = Array.isArray(data) ? data : [];
    return c.json(ok({ items, active: items.filter((row: any) => row?.is_active === true).length }, rid));
  } catch (dbError) {
    console.error("[automations:list]", dbError);
    return dbUnavailable(c, rid, dbError);
  }
});

/** Создать правило: validateRule → 422; scope ≠ self → только teacher/admin; лимит 20 активных. */
automations.post("/", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase") as any;
  const user = c.get("user");
  let payload: unknown = null;
  try {
    payload = await c.req.json();
  } catch {
    payload = null;
  }
  if (!isPlainObject(payload)) {
    return sendError(c, rid, 422, "VALIDATION_ERROR", "Ожидается JSON-объект");
  }

  const checked = validateRule(payload);
  if (!checked.ok) {
    return sendError(c, rid, 422, "VALIDATION_ERROR", "Правило не прошло проверку", validationDetails(checked.errors));
  }
  const value = checked.value;

  if (value.scope.kind !== "self" && !(await hasElevatedRole(db, user.id))) {
    return sendError(c, rid, 403, "FORBIDDEN", "Правила для группы или студента доступны преподавателю");
  }

  try {
    const { data: activeRows, error: activeError } = await db
      .from("automation_rules")
      .select("id")
      .eq("owner_id", user.id)
      .eq("is_active", true)
      .limit(RULE_LIMIT_ACTIVE);
    if (activeError) throw activeError;
    if ((activeRows || []).length >= RULE_LIMIT_ACTIVE) {
      return sendError(c, rid, 422, "RULE_LIMIT", `Не больше ${RULE_LIMIT_ACTIVE} активных правил`);
    }

    const stamp = new Date().toISOString();
    const { data, error } = await db
      .from("automation_rules")
      .insert({
        owner_id: user.id,
        title: value.title,
        trigger: value.trigger,
        conditions: value.conditions,
        actions: value.actions,
        scope: value.scope,
        max_runs_per_day: value.max_runs_per_day,
        is_active: value.is_active,
        version: 1,
        created_at: stamp,
        updated_at: stamp,
      })
      .select(RULE_FIELDS)
      .single();
    if (error) throw error;
    return c.json(ok({ rule: data }, rid), 201);
  } catch (dbError) {
    console.error("[automations:create]", dbError);
    return dbUnavailable(c, rid, dbError);
  }
});

/** Свой журнал срабатываний (последние 50; опциональный фильтр rule_id). */
automations.get("/runs", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase") as any;
  const user = c.get("user");
  const ruleId = String(c.req.query("rule_id") ?? "").trim();
  if (ruleId && !UUID.test(ruleId)) {
    return sendError(c, rid, 422, "VALIDATION_ERROR", "Некорректный rule_id");
  }
  const rawLimit = Number(c.req.query("limit") ?? 50);
  const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, Math.floor(rawLimit))) : 50;
  try {
    let query = db
      .from("automation_runs")
      .select(RUN_FIELDS)
      .eq("owner_id", user.id);
    if (ruleId) query = query.eq("rule_id", ruleId);
    const { data, error } = await query.order("created_at", { ascending: false }).limit(limit);
    if (error) throw error;
    return c.json(ok({ items: Array.isArray(data) ? data : [] }, rid));
  } catch (dbError) {
    console.error("[automations:runs]", dbError);
    return dbUnavailable(c, rid, dbError);
  }
});

/** Одно своё правило. */
automations.get("/:id", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") ?? "");
  if (!UUID.test(id)) return sendError(c, rid, 422, "VALIDATION_ERROR", "Некорректный идентификатор правила");
  try {
    const rule = await loadOwnRule(c.get("supabase") as any, id, c.get("user").id);
    if (!rule) return sendError(c, rid, 404, "NOT_FOUND", "Правило не найдено");
    return c.json(ok({ rule }, rid));
  } catch (dbError) {
    console.error("[automations:get]", dbError);
    return dbUnavailable(c, rid, dbError);
  }
});

/** Правка своего правила: version++, чужие → 404; тело проверяется целиком. */
automations.patch("/:id", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") ?? "");
  if (!UUID.test(id)) return sendError(c, rid, 422, "VALIDATION_ERROR", "Некорректный идентификатор правила");
  const db = c.get("supabase") as any;
  const user = c.get("user");
  let payload: unknown = null;
  try {
    payload = await c.req.json();
  } catch {
    payload = null;
  }
  if (!isPlainObject(payload)) {
    return sendError(c, rid, 422, "VALIDATION_ERROR", "Ожидается JSON-объект");
  }
  if (!Object.keys(payload).length) {
    return sendError(c, rid, 422, "VALIDATION_ERROR", "Нечего обновлять");
  }

  try {
    const existing = await loadOwnRule(db, id, user.id);
    if (!existing) return sendError(c, rid, 404, "NOT_FOUND", "Правило не найдено");

    const candidate = {
      title: payload.title !== undefined ? payload.title : existing.title,
      trigger: payload.trigger !== undefined ? payload.trigger : existing.trigger,
      conditions: payload.conditions !== undefined ? payload.conditions : existing.conditions,
      actions: payload.actions !== undefined ? payload.actions : existing.actions,
      scope: payload.scope !== undefined ? payload.scope : existing.scope,
      max_runs_per_day:
        payload.max_runs_per_day !== undefined ? payload.max_runs_per_day : existing.max_runs_per_day,
      is_active: payload.is_active !== undefined ? payload.is_active : existing.is_active,
    };
    const checked = validateRule(candidate);
    if (!checked.ok) {
      return sendError(c, rid, 422, "VALIDATION_ERROR", "Правило не прошло проверку", validationDetails(checked.errors));
    }
    const value = checked.value;
    if (value.scope.kind !== "self" && !(await hasElevatedRole(db, user.id))) {
      return sendError(c, rid, 403, "FORBIDDEN", "Правила для группы или студента доступны преподавателю");
    }

    const { data, error } = await db
      .from("automation_rules")
      .update({
        title: value.title,
        trigger: value.trigger,
        conditions: value.conditions,
        actions: value.actions,
        scope: value.scope,
        max_runs_per_day: value.max_runs_per_day,
        is_active: value.is_active,
        version: (Number(existing.version ?? 1) || 1) + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("owner_id", user.id)
      .select(RULE_FIELDS)
      .maybeSingle();
    if (error) throw error;
    if (!data) return sendError(c, rid, 404, "NOT_FOUND", "Правило не найдено");
    return c.json(ok({ rule: data }, rid));
  } catch (dbError) {
    console.error("[automations:update]", dbError);
    return dbUnavailable(c, rid, dbError);
  }
});

/** Удалить своё правило (журнал остаётся, rule_id = null по FK on delete set null). */
automations.delete("/:id", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") ?? "");
  if (!UUID.test(id)) return sendError(c, rid, 422, "VALIDATION_ERROR", "Некорректный идентификатор правила");
  try {
    const { data, error } = await (c.get("supabase") as any)
      .from("automation_rules")
      .delete()
      .eq("id", id)
      .eq("owner_id", c.get("user").id)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return sendError(c, rid, 404, "NOT_FOUND", "Правило не найдено");
    return c.json(ok({ deleted: true, id }, rid));
  } catch (dbError) {
    console.error("[automations:delete]", dbError);
    return dbUnavailable(c, rid, dbError);
  }
});

/** Предпросмотр «что изменится»: план действий без записи (§8). */
automations.post("/:id/preview", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") ?? "");
  if (!UUID.test(id)) return sendError(c, rid, 422, "VALIDATION_ERROR", "Некорректный идентификатор правила");
  try {
    const rule = await loadOwnRule(c.get("supabase") as any, id, c.get("user").id);
    if (!rule) return sendError(c, rid, 404, "NOT_FOUND", "Правило не найдено");
    const code = String(rule?.trigger?.code ?? "");
    const facts = buildFacts(code, code === "time.daily_at" ? { now: Date.now() } : {});
    const preview = planActions(rule, facts, {});
    return c.json(ok({ rule_id: id, preview, writes: false }, rid));
  } catch (dbError) {
    console.error("[automations:preview]", dbError);
    return dbUnavailable(c, rid, dbError);
  }
});

/** Журнал конкретного своего правила (последние 50). */
automations.get("/:id/runs", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") ?? "");
  if (!UUID.test(id)) return sendError(c, rid, 422, "VALIDATION_ERROR", "Некорректный идентификатор правила");
  const db = c.get("supabase") as any;
  const user = c.get("user");
  try {
    const rule = await loadOwnRule(db, id, user.id);
    if (!rule) return sendError(c, rid, 404, "NOT_FOUND", "Правило не найдено");
    const { data, error } = await db
      .from("automation_runs")
      .select(RUN_FIELDS)
      .eq("rule_id", id)
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return c.json(ok({ rule_id: id, items: Array.isArray(data) ? data : [] }, rid));
  } catch (dbError) {
    console.error("[automations:rule-runs]", dbError);
    return dbUnavailable(c, rid, dbError);
  }
});

export default automations;
