/**
 * OS-APP-CONSTRUCTOR-1 — CRUD «мини-инструментов» (os_app_definitions).
 *
 * Каркас маршрута: таблица в прод-БД ещё НЕ создана (черновик
 * database/migrations/20261221draft_os_app_definitions.sql), маршрут НЕ
 * зарегистрирован в src/index.ts: строку регистрации добавляет координатор
 * (см. отчёт пака). Дизайн — docs/OS-APP-CONSTRUCTOR-DESIGN-2026-12-21.md,
 * инкремент 1 — docs/OS-APP-CONSTRUCTOR-INCREMENT1-2026-12-21.md.
 *
 * Права (зеркалят RLS черновика и дизайн §5):
 *  - чтение: свои + публичные (is_public = true); чужое приватное — 404
 *    (существование не раскрываем), чужое публичное — 200;
 *  - запись (PATCH/DELETE): только владелец; чужое приватное — 404,
 *    чужое публичное — 403 (видно, но не твоё);
 *  - схема проверяется реестром src/shared/apps/blocks.ts (единственный
 *    источник правды): неизвестный блок, неизвестный data_source, ключи
 *    html/script/onClick/..., URL javascript: — 422, а не «проигнорируем»;
 *  - таблицы в БД нет (код 42P01) и любой сбой БД — 503 DB_UNAVAILABLE,
 *    никогда 500.
 */
import { Hono } from "hono";
import type { Env } from "../env";
import type { AuthVariables } from "../middleware/auth";
import { requireAuth } from "../middleware/auth";
import { fail, ok, requestId } from "../lib/response";
import {
  APP_KINDS,
  FORBIDDEN_KEYS,
  SCHEMA_LIMITS,
  isAppKind,
  validateAppDefinition,
  validateAppSchema,
} from "../../../../src/shared/apps/blocks.ts";

const APP_FIELDS = "id,owner_id,kind,title,description,schema,is_public,version,created_at,updated_at";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Поля, которые можно менять PATCH-ом; всё остальное в теле — 422. */
const PATCH_FIELDS = new Set(["kind", "title", "description", "is_public", "schema"]);
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const FETCH_LIMIT = 500;

const apps = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

function error(c: any, rid: string, status: number, code: string, message: string, details?: unknown) {
  const { body, status: responseStatus } = fail(code, message, status, rid, details as any);
  return c.json(body, responseStatus as any);
}

/** Таблица не создана — 42P01; иначе — тоже сбой БД, но детали разные. */
function dbUnavailableDetails(dbError: unknown): { code: "42P01" } | undefined {
  return String((dbError as { code?: unknown })?.code || "") === "42P01" ? { code: "42P01" } : undefined;
}

const RUN_FIELDS = "id,app_id,user_id,state,created_at,updated_at";
const RUN_STATE_MAX_BYTES = 32768;

function stateHasForbiddenKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(stateHasForbiddenKey);
  if (!value || typeof value !== "object") return false;
  return Object.entries(value as Record<string, unknown>).some(
    ([key, child]) => (FORBIDDEN_KEYS as readonly string[]).includes(key.toLowerCase()) || stateHasForbiddenKey(child),
  );
}

/** Состояние прогона: чистый JSON-объект до 32 КиБ без HTML/JS-ключей. */
export function validateRunState(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "state: ожидается JSON-объект";
  if (stateHasForbiddenKey(value)) return "state: запрещённые ключи (HTML/JS)";
  try {
    if (JSON.stringify(value).length > RUN_STATE_MAX_BYTES) return `state: не больше ${RUN_STATE_MAX_BYTES} байт`;
  } catch {
    return "state: не сериализуется в JSON";
  }
  return null;
}

/** Читаемое приложение (своё или публичное); чужое приватное — 404. */
async function readableApp(db: any, id: string, userId: string): Promise<{ ok: true; app: any } | { ok: false }> {
  const { data, error: readError } = await db
    .from("os_app_definitions")
    .select("id,owner_id,is_public")
    .eq("id", id)
    .maybeSingle();
  if (readError) throw readError;
  if (!data || (String(data.owner_id) !== userId && data.is_public !== true)) return { ok: false };
  return { ok: true, app: data };
}

/** Свои + публичные, слияние по id, сортировка и пагинация в коде. */
apps.get("/", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase") as any;
  const user = c.get("user");
  const rawPage = parseInt(c.req.query("page") ?? "", 10);
  const rawSize = parseInt(c.req.query("page_size") ?? "", 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const pageSize =
    Number.isFinite(rawSize) && rawSize > 0 ? Math.min(rawSize, MAX_PAGE_SIZE) : DEFAULT_PAGE_SIZE;
  try {
    const [ownRows, publicRows] = await Promise.all([
      db.from("os_app_definitions").select(APP_FIELDS).eq("owner_id", user.id).limit(FETCH_LIMIT),
      db.from("os_app_definitions").select(APP_FIELDS).eq("is_public", true).limit(FETCH_LIMIT),
    ]);
    if (ownRows.error) throw ownRows.error;
    if (publicRows.error) throw publicRows.error;
    const byId = new Map<string, any>();
    for (const row of [...(ownRows.data || []), ...(publicRows.data || [])]) {
      if (row?.id && !byId.has(String(row.id))) byId.set(String(row.id), row);
    }
    const sorted = Array.from(byId.values()).sort((a, b) =>
      String(b.created_at || "").localeCompare(String(a.created_at || "")),
    );
    const start = (page - 1) * pageSize;
    return c.json(
      ok({ items: sorted.slice(start, start + pageSize), total: sorted.length, page, page_size: pageSize }, rid),
    );
  } catch (dbError) {
    console.error("[apps:list]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Приложения временно недоступны", dbUnavailableDetails(dbError));
  }
});

/** Создание: валидация реестром (422), version = 1, владелец — из сессии. */
apps.post("/", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase") as any;
  const user = c.get("user");
  let payload: unknown = null;
  try {
    payload = await c.req.json();
  } catch {
    payload = null;
  }
  const validation = validateAppDefinition(payload);
  if (!validation.ok) {
    return error(c, rid, 422, "VALIDATION_ERROR", "Данные приложения не прошли проверку", {
      errors: validation.errors,
    });
  }
  const input = payload as Record<string, any>;
  try {
    const { data, error: insertError } = await db
      .from("os_app_definitions")
      .insert({
        owner_id: user.id,
        kind: input.kind,
        title: String(input.title).trim(),
        description: input.description === undefined ? null : String(input.description).trim(),
        is_public: input.is_public === undefined ? false : input.is_public,
        schema: input.schema,
        version: 1,
      })
      .select(APP_FIELDS)
      .single();
    if (insertError) throw insertError;
    return c.json(ok({ app: data }, rid), 201);
  } catch (dbError) {
    console.error("[apps:create]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось создать приложение", dbUnavailableDetails(dbError));
  }
});

/** Один инстанс: свои + публичные; чужое приватное — 404. */
apps.get("/:id", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase") as any;
  const user = c.get("user");
  const id = String(c.req.param("id") ?? "");
  if (!UUID_RE.test(id)) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный идентификатор приложения");
  try {
    const { data, error: readError } = await db
      .from("os_app_definitions")
      .select(APP_FIELDS)
      .eq("id", id)
      .maybeSingle();
    if (readError) throw readError;
    if (!data) return error(c, rid, 404, "NOT_FOUND", "Приложение не найдено");
    if (String(data.owner_id) !== user.id && data.is_public !== true) {
      // Не раскрываем существование чужого приватного приложения.
      return error(c, rid, 404, "NOT_FOUND", "Приложение не найдено");
    }
    return c.json(ok({ app: data }, rid));
  } catch (dbError) {
    console.error("[apps:get]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось загрузить приложение", dbUnavailableDetails(dbError));
  }
});

/** GET /:id/run — состояние прогона текущего пользователя (или null). */
apps.get("/:id/run", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase") as any;
  const user = c.get("user");
  const id = String(c.req.param("id") ?? "");
  if (!UUID_RE.test(id)) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный идентификатор приложения");
  try {
    const readable = await readableApp(db, id, user.id);
    if (!readable.ok) return error(c, rid, 404, "NOT_FOUND", "Приложение не найдено");
    const { data: rows, error: runError } = await db
      .from("os_app_runs")
      .select(RUN_FIELDS)
      .eq("app_id", id)
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(1);
    if (runError) throw runError;
    return c.json(ok({ run: (rows || [])[0] ?? null }, rid));
  } catch (dbError) {
    console.error("[apps:run:get]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось загрузить прогресс приложения", dbUnavailableDetails(dbError));
  }
});

/** PUT /:id/run — сохранить состояние прогона (одна строка на пару app+user). */
apps.put("/:id/run", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase") as any;
  const user = c.get("user");
  const id = String(c.req.param("id") ?? "");
  if (!UUID_RE.test(id)) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный идентификатор приложения");
  let payload: unknown = null;
  try {
    payload = await c.req.json();
  } catch {
    payload = null;
  }
  const state = (payload as { state?: unknown } | null)?.state;
  const stateError = validateRunState(state);
  if (stateError) return error(c, rid, 422, "VALIDATION_ERROR", stateError);
  try {
    const readable = await readableApp(db, id, user.id);
    if (!readable.ok) return error(c, rid, 404, "NOT_FOUND", "Приложение не найдено");
    const { data: existingRows, error: readError } = await db
      .from("os_app_runs")
      .select("id")
      .eq("app_id", id)
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(1);
    if (readError) throw readError;
    const existing = (existingRows || [])[0];
    const saved = existing?.id
      ? await db
          .from("os_app_runs")
          .update({ state, updated_at: new Date().toISOString() })
          .eq("id", existing.id)
          .eq("user_id", user.id)
          .select(RUN_FIELDS)
          .maybeSingle()
      : await db
          .from("os_app_runs")
          .insert({ app_id: id, user_id: user.id, state })
          .select(RUN_FIELDS)
          .maybeSingle();
    if (saved.error) throw saved.error;
    return c.json(ok({ run: saved.data }, rid));
  } catch (dbError) {
    console.error("[apps:run:put]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось сохранить прогресс приложения", dbUnavailableDetails(dbError));
  }
});

/** Правка: только владелец; version + 1 при каждом успешном изменении. */
apps.patch("/:id", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase") as any;
  const user = c.get("user");
  const id = String(c.req.param("id") ?? "");
  if (!UUID_RE.test(id)) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный идентификатор приложения");
  let payload: unknown = null;
  try {
    payload = await c.req.json();
  } catch {
    payload = null;
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return error(c, rid, 422, "VALIDATION_ERROR", "Ожидается JSON-объект");
  }
  const input = payload as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    if (!PATCH_FIELDS.has(key)) {
      return error(c, rid, 422, "VALIDATION_ERROR", `Поле «${key}» менять нельзя`);
    }
  }
  if (input.kind !== undefined) {
    if (!isAppKind(input.kind)) {
      return error(c, rid, 422, "VALIDATION_ERROR", `kind: допустимые значения — ${APP_KINDS.join(", ")}`);
    }
    patch.kind = input.kind;
  }
  if (input.title !== undefined) {
    const title = String(input.title).trim();
    if (!title || title.length > SCHEMA_LIMITS.titleMax) {
      return error(c, rid, 422, "VALIDATION_ERROR", "title обязательно и не длиннее 120 символов");
    }
    patch.title = title;
  }
  if (input.description !== undefined) {
    const description = String(input.description).trim();
    if (description.length > SCHEMA_LIMITS.descriptionMax) {
      return error(c, rid, 422, "VALIDATION_ERROR", "description не длиннее 1000 символов");
    }
    patch.description = description;
  }
  if (input.is_public !== undefined) {
    if (typeof input.is_public !== "boolean") {
      return error(c, rid, 422, "VALIDATION_ERROR", "is_public — boolean");
    }
    patch.is_public = input.is_public;
  }
  if (input.schema !== undefined) {
    const schemaResult = validateAppSchema(input.schema);
    if (!schemaResult.ok) {
      return error(c, rid, 422, "VALIDATION_ERROR", "Схема не прошла проверку", { errors: schemaResult.errors });
    }
    patch.schema = input.schema;
  }
  if (!Object.keys(patch).length) return error(c, rid, 422, "VALIDATION_ERROR", "Нечего обновлять");
  try {
    const { data: current, error: readError } = await db
      .from("os_app_definitions")
      .select(APP_FIELDS)
      .eq("id", id)
      .maybeSingle();
    if (readError) throw readError;
    if (!current) return error(c, rid, 404, "NOT_FOUND", "Приложение не найдено");
    if (String(current.owner_id) !== user.id) {
      return current.is_public
        ? error(c, rid, 403, "FORBIDDEN", "Изменять приложение может только владелец")
        : error(c, rid, 404, "NOT_FOUND", "Приложение не найдено");
    }
    patch.version = Number(current.version || 0) + 1;
    patch.updated_at = new Date().toISOString();
    const { data, error: updateError } = await db
      .from("os_app_definitions")
      .update(patch)
      .eq("id", id)
      .select(APP_FIELDS)
      .maybeSingle();
    if (updateError) throw updateError;
    if (!data) return error(c, rid, 404, "NOT_FOUND", "Приложение не найдено");
    return c.json(ok({ app: data }, rid));
  } catch (dbError) {
    console.error("[apps:update]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось обновить приложение", dbUnavailableDetails(dbError));
  }
});

/** Удаление: только владелец; чужое приватное — 404, публичное — 403. */
apps.delete("/:id", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase") as any;
  const user = c.get("user");
  const id = String(c.req.param("id") ?? "");
  if (!UUID_RE.test(id)) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный идентификатор приложения");
  try {
    const { data: current, error: readError } = await db
      .from("os_app_definitions")
      .select(APP_FIELDS)
      .eq("id", id)
      .maybeSingle();
    if (readError) throw readError;
    if (!current) return error(c, rid, 404, "NOT_FOUND", "Приложение не найдено");
    if (String(current.owner_id) !== user.id) {
      return current.is_public
        ? error(c, rid, 403, "FORBIDDEN", "Удалить приложение может только владелец")
        : error(c, rid, 404, "NOT_FOUND", "Приложение не найдено");
    }
    const { data, error: deleteError } = await db
      .from("os_app_definitions")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (deleteError) throw deleteError;
    if (!data) return error(c, rid, 404, "NOT_FOUND", "Приложение не найдено");
    return c.json(ok({ deleted: true, id }, rid));
  } catch (dbError) {
    console.error("[apps:delete]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось удалить приложение", dbUnavailableDetails(dbError));
  }
});

export default apps;
