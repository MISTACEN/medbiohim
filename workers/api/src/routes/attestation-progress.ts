import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";

/**
 * S1-A — серверный прогресс аттестаций (замена localStorage браузера).
 *
 * Таблица public.attestation_progress — черновик
 * database/migrations/20261224draft_attestation_progress.sql: одна строка на
 * user_id + subject_slug + attestation_slug, RLS owner-only. Пока миграция не
 * применена (42P01) маршруты отвечают 503 с честным сообщением, а клиент
 * продолжает работать на localStorage.
 *
 * state — тот же формат, что serializeAttestationProgress в
 * src/lib/attestation-storage.ts: read/correct/tasks/checked (массивы id),
 * answers (id → индексы), drafts (id → текст черновика).
 */
const attestationProgress = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const STATE_KEYS = new Set(["read", "correct", "tasks", "checked", "answers", "drafts"]);
const STATE_LIST_KEYS = new Set(["read", "correct", "tasks", "checked"]);
const STATE_MAP_KEYS = new Set(["answers", "drafts"]);
const MAX_LIST_ITEMS = 500;
const MAX_MAP_KEYS = 500;
const MAX_STATE_BYTES = 32768;

function isMissingTable(error: unknown): boolean {
  const code = String((error as { code?: unknown })?.code || "");
  return code === "42P01" || code === "PGRST205";
}

/** Валидация state: только объявленные ключи, ограниченные размеры. */
export function validateAttestationState(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "state: ожидается JSON-объект";
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!STATE_KEYS.has(key)) return `state.${key}: неизвестный ключ`;
  }
  for (const key of STATE_LIST_KEYS) {
    const list = record[key];
    if (list === undefined) continue;
    if (!Array.isArray(list) || list.length > MAX_LIST_ITEMS) return `state.${key}: массив до ${MAX_LIST_ITEMS} элементов`;
    if (list.some((item) => typeof item !== "string" || item.length > 200)) {
      return `state.${key}: строки до 200 символов`;
    }
  }
  for (const key of STATE_MAP_KEYS) {
    const map = record[key];
    if (map === undefined) continue;
    if (!map || typeof map !== "object" || Array.isArray(map)) return `state.${key}: ожидается объект`;
    const entries = Object.entries(map as Record<string, unknown>);
    if (entries.length > MAX_MAP_KEYS) return `state.${key}: не больше ${MAX_MAP_KEYS} ключей`;
    for (const [itemKey, itemValue] of entries) {
      if (itemKey.length > 200) return `state.${key}: ключ длиннее 200 символов`;
      if (key === "answers") {
        if (!Array.isArray(itemValue) || itemValue.length > 50) return `state.answers: массивы индексов до 50`;
        if (itemValue.some((n) => !Number.isInteger(Number(n)))) return `state.answers: ожидаются целые индексы`;
      } else if (typeof itemValue !== "string" || itemValue.length > 20000) {
        return `state.drafts: строки до 20000 символов`;
      }
    }
  }
  try {
    if (JSON.stringify(value).length > MAX_STATE_BYTES) return `state: не больше ${MAX_STATE_BYTES} байт`;
  } catch {
    return "state: не сериализуется в JSON";
  }
  return null;
}

attestationProgress.get("/", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const user = c.get("user");
  const subject = String(c.req.query("subject_slug") || "").trim();
  const slug = String(c.req.query("slug") || "").trim();
  if (!SLUG_RE.test(subject) || !SLUG_RE.test(slug)) {
    const { body, status } = fail("VALIDATION_ERROR", "Нужны subject_slug и slug аттестации", 422, rid);
    return c.json(body, status as 422);
  }
  try {
    const { data, error } = await db
      .from("attestation_progress")
      .select("state,updated_at")
      .eq("user_id", user.id)
      .eq("subject_slug", subject)
      .eq("attestation_slug", slug)
      .maybeSingle();
    if (error) throw error;
    return c.json(ok({ state: data?.state ?? {}, updated_at: data?.updated_at ?? null }, rid));
  } catch (dbError) {
    console.error("[attestation-progress:get]", dbError);
    const missing = isMissingTable(dbError);
    const { body, status } = fail(
      missing ? "PROGRESS_NOT_MIGRATED" : "DB_UNAVAILABLE",
      missing ? "Серверный прогресс появится после применения миграции attestation_progress" : "Не удалось загрузить прогресс аттестации",
      503,
      rid,
    );
    return c.json(body, status as 503);
  }
});

attestationProgress.put("/", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const user = c.get("user");
  let payload: any;
  try {
    payload = await c.req.json();
  } catch {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный JSON", 400, rid);
    return c.json(body, status as 400);
  }
  const subject = String(payload?.subject_slug || "").trim();
  const slug = String(payload?.slug || "").trim();
  if (!SLUG_RE.test(subject) || !SLUG_RE.test(slug)) {
    const { body, status } = fail("VALIDATION_ERROR", "Нужны subject_slug и slug аттестации", 422, rid);
    return c.json(body, status as 422);
  }
  const state = payload?.state;
  const stateError = validateAttestationState(state);
  if (stateError) {
    const { body, status } = fail("VALIDATION_ERROR", stateError, 422, rid);
    return c.json(body, status as 422);
  }
  try {
    const { data: existing, error: readError } = await db
      .from("attestation_progress")
      .select("id")
      .eq("user_id", user.id)
      .eq("subject_slug", subject)
      .eq("attestation_slug", slug)
      .maybeSingle();
    if (readError) throw readError;
    const fields = "user_id,subject_slug,attestation_slug,state,created_at,updated_at";
    const saved = existing?.id
      ? await db
          .from("attestation_progress")
          .update({ state, updated_at: new Date().toISOString() })
          .eq("id", existing.id)
          .eq("user_id", user.id)
          .select(fields)
          .maybeSingle()
      : await db
          .from("attestation_progress")
          .insert({ user_id: user.id, subject_slug: subject, attestation_slug: slug, state })
          .select(fields)
          .maybeSingle();
    if (saved.error) throw saved.error;
    return c.json(ok({ run: saved.data }, rid));
  } catch (dbError) {
    console.error("[attestation-progress:put]", dbError);
    const missing = isMissingTable(dbError);
    const { body, status } = fail(
      missing ? "PROGRESS_NOT_MIGRATED" : "DB_UNAVAILABLE",
      missing ? "Серверный прогресс появится после применения миграции attestation_progress" : "Не удалось сохранить прогресс аттестации",
      503,
      rid,
    );
    return c.json(body, status as 503);
  }
});

export default attestationProgress;
