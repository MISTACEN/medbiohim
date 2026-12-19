/**
 * У-768: feature flags в БД (`app_flags`).
 *
 * Маршрут сводит обе стороны в одном файле:
 *  - `GET  /api/v1/flags`              — чтение флагов любым вошедшим (RLS SELECT);
 *  - `GET  /api/v1/admin/flags`        — полный список для администратора;
 *  - `PATCH /api/v1/admin/flags/:key`  — установка enabled/rollout_pct/description.
 *
 * Запись — только строгий админ (STRICT_ADMINS) и только служебным клиентом:
 * у `app_flags` есть лишь SELECT-политика для authenticated, поэтому запись
 * пользовательским токеном молча отклонялась бы RLS.
 */
import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";
import { bodyJson } from "../lib/request-body";
import { STRICT_ADMINS, gate } from "./admin/shared";

const flags = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

/** Ключ флага: латиница в нижнем регистре, цифры, `. _ -`, до 64 символов. */
const KEY_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const FLAG_COLUMNS = "key, enabled, rollout_pct, description, updated_at";
const MIGRATION_HINT = "миграция 20261219190000_app_flags.sql не применена?";

function error(c: any, rid: string, status: number, code: string, message: string) {
  const { body, status: responseStatus } = fail(code, message, status, rid);
  return c.json(body, responseStatus as any);
}

function logFailure(scope: string, cause: unknown) {
  console.error(`[${scope}]`, cause instanceof Error ? cause.message : String(cause));
}

async function listFlags(c: any, rid: string, scope: string) {
  const { data, error: queryError } = await c
    .get("supabase")
    .from("app_flags")
    .select(FLAG_COLUMNS)
    .order("key", { ascending: true });
  if (queryError) throw queryError;
  return c.json(ok({ items: data || [] }, rid));
}

/** Публичное (для вошедших) чтение флагов: по нему клиент решает, что показать. */
flags.get("/flags", requireAuth, async (c) => {
  const rid = requestId();
  try {
    return await listFlags(c, rid, "flags:list");
  } catch (cause) {
    logFailure("flags:list", cause);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Флаги временно недоступны");
  }
});

/** Полный список флагов для админки (включая выключенные и description). */
flags.get("/admin/flags", requireAuth, async (c) => {
  const rid = requestId();
  if (!(await gate(c, STRICT_ADMINS))) return c.res;
  try {
    return await listFlags(c, rid, "admin:flags:list");
  } catch (cause) {
    logFailure("admin:flags:list", cause);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Флаги временно недоступны");
  }
});

/**
 * PATCH /admin/flags/:key
 * body: { enabled?: boolean, rollout_pct?: number, description?: string | null }
 *
 * Upsert по ключу: новый флаг создаётся сразу с переданными полями (остальные
 * берут значения колонок по умолчанию), существующий — обновляется только по
 * присланным полям. `updated_at` всегда новый.
 */
flags.patch("/admin/flags/:key", requireAuth, async (c) => {
  const rid = requestId();
  if (!(await gate(c, STRICT_ADMINS))) return c.res;

  const key = c.req.param("key") || "";
  if (!KEY_PATTERN.test(key)) {
    return error(c, rid, 422, "VALIDATION_ERROR", "Ключ флага: латиница, цифры и . _ -, до 64 символов");
  }

  const input = await bodyJson(c);
  if (!input) return error(c, rid, 422, "VALIDATION_ERROR", "Нужно JSON-тело запроса");

  const hasEnabled = input.enabled !== undefined;
  const hasRollout = input.rollout_pct !== undefined;
  const hasDescription = input.description !== undefined;
  if (!hasEnabled && !hasRollout && !hasDescription) {
    return error(c, rid, 422, "VALIDATION_ERROR", "Нет полей для обновления: enabled, rollout_pct или description");
  }

  const row: Record<string, unknown> = { key, updated_at: new Date().toISOString() };

  if (hasEnabled) {
    if (typeof input.enabled !== "boolean") {
      return error(c, rid, 422, "VALIDATION_ERROR", "Поле enabled должно быть true или false");
    }
    row.enabled = input.enabled;
  }

  if (hasRollout) {
    // pack-61: Number(null)=0 и Number(true)=1 проходили как «целое» — требуем именно число.
    const pct = input.rollout_pct;
    if (typeof pct !== "number" || !Number.isInteger(pct) || pct < 0 || pct > 100) {
      return error(c, rid, 422, "VALIDATION_ERROR", "rollout_pct — целое число от 0 до 100");
    }
    row.rollout_pct = pct;
  }

  if (hasDescription) {
    if (input.description !== null && typeof input.description !== "string") {
      return error(c, rid, 422, "VALIDATION_ERROR", "description — строка или null");
    }
    const description = input.description === null ? null : String(input.description).trim();
    if (description && description.length > 500) {
      return error(c, rid, 422, "VALIDATION_ERROR", "description — не длиннее 500 символов");
    }
    row.description = description || null;
  }

  const service = createServiceClient(c.env);
  if (!service) {
    return error(c, rid, 503, "DB_UNAVAILABLE", "Служебный клиент Supabase недоступен — флаг не сохранён");
  }

  try {
    const { data, error: writeError } = await service
      .from("app_flags")
      .upsert(row, { onConflict: "key" })
      .select(FLAG_COLUMNS)
      .single();
    if (writeError) throw writeError;
    return c.json(ok({ item: data }, rid));
  } catch (cause) {
    logFailure("admin:flags:set", cause);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Флаг временно недоступен");
  }
});

export default flags;
