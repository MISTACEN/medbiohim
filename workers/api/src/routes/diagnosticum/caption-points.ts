/**
 * Ф3-02: координаты подписей на снимках диагностикума.
 *
 * GET  /diagnosticum/captions/:cardKey/points — подписи снимка; открыт всем,
 *      как и сам снимок в атласе (RLS `caption_points_read`).
 * PUT  /diagnosticum/captions/:cardKey/points — заменяет набор подписей
 *      снимка; только admin/teacher — и здесь, и политикой `caption_points`.
 *
 * Запись идёт клиентом пользователя (не service-role): RLS остаётся второй
 * линией защиты, даже если проверка ролей в маршруте когда-нибудь сломается.
 * Сначала upsert (добавить/сдвинуть), потом удаление исчезнувших: обрыв между
 * шагами не теряет данные, а оставляет лишние строки, которые уберёт следующий
 * PUT.
 */
import { Hono } from "hono";
import { fail, ok, requestId } from "../../lib/response";
import { requireAuth, type AuthVariables } from "../../middleware/auth";
import { callerRoles } from "../../lib/permissions";
import { createAnonClient } from "../../lib/supabase";
import type { Env } from "../../env";
import { CARD_KEY_PATTERN, normalizeCaptionPoints } from "./caption-points-model";
import { isMissingTable } from "./shared";

const captionPoints = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const COLUMNS = "id,card_key,caption_text,x,y,created_at,updated_at";
/** Те же роли, что в политике caption_points_write_admin_teacher. */
const WRITERS = ["admin", "teacher"];
/** 42501 = RLS отказала в записи; отдельный ответ честнее, чем «БД недоступна». */
const RLS_DENIED = "42501";

type PointRow = {
  id: string;
  card_key: string;
  caption_text: string;
  x: number | string;
  y: number | string;
  created_at: string;
  updated_at: string;
};

/** PostgREST отдаёт numeric числом, но в части конфигураций — строкой. */
function publicPoint(row: PointRow) {
  return {
    id: String(row.id),
    caption_text: String(row.caption_text),
    x: Number(row.x),
    y: Number(row.y),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** Клиент для публичного чтения: без SUPABASE_URL он просто не создаётся. */
function anonOrNull(env: Env) {
  try {
    return createAnonClient(env);
  } catch {
    return null;
  }
}

/** GET — публичное чтение: гостю не нужен Bearer, RLS отдаёт select всем. */
captionPoints.get("/captions/:cardKey/points", async (c) => {
  const rid = requestId();
  const cardKey = String(c.req.param("cardKey") || "").trim();
  if (!CARD_KEY_PATTERN.test(cardKey)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный ключ карточки", 422, rid);
    return c.json(body, status as 422);
  }

  const db = anonOrNull(c.env);
  if (!db) {
    const { body, status } = fail("DB_UNAVAILABLE", "Подписи недоступны", 503, rid);
    return c.json(body, status as 503);
  }

  const { data, error } = await db
    .from("caption_points")
    .select(COLUMNS)
    .eq("card_key", cardKey)
    .order("created_at", { ascending: true });

  if (error) {
    // Миграция ещё не применена: пустой список вместо 503 — инструмент и
    // диагностикум продолжают работать, страница честно говорит «не мигрировано».
    if (isMissingTable(error)) return c.json(ok({ card_key: cardKey, points: [], migrated: false }, rid));
    console.error("[diagnosticum:caption-points:get]", error.message, rid);
    const { body, status } = fail("DB_UNAVAILABLE", "Не удалось прочитать подписи", 503, rid);
    return c.json(body, status as 503);
  }

  return c.json(
    ok({ card_key: cardKey, points: (data || []).map((row) => publicPoint(row as PointRow)), migrated: true }, rid),
  );
});

/** PUT — замена набора подписей снимка; только admin/teacher. */
captionPoints.put("/captions/:cardKey/points", requireAuth, async (c) => {
  const rid = requestId();
  const cardKey = String(c.req.param("cardKey") || "").trim();
  if (!CARD_KEY_PATTERN.test(cardKey)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный ключ карточки", 422, rid);
    return c.json(body, status as 422);
  }

  let roles: string[];
  try {
    roles = await callerRoles(c.get("supabase"), c.get("user").id);
  } catch {
    const { body, status } = fail("ROLE_CHECK_UNAVAILABLE", "Не удалось проверить права доступа", 503, rid);
    return c.json(body, status as 503);
  }
  if (!roles.some((role) => WRITERS.includes(role))) {
    const { body, status } = fail("FORBIDDEN", "Подписи на снимке правят admin и преподаватель", 403, rid);
    return c.json(body, status as 403);
  }

  const payload = await c.req.json().catch(() => null);
  const parsed = normalizeCaptionPoints(payload);
  if ("error" in parsed) {
    const { body, status } = fail("VALIDATION_ERROR", parsed.error, 422, rid);
    return c.json(body, status as 422);
  }

  const db = c.get("supabase");
  const { data: existing, error: readError } = await db
    .from("caption_points")
    .select("id,caption_text")
    .eq("card_key", cardKey);
  if (readError) {
    if (isMissingTable(readError)) {
      const { body, status } = fail(
        "NOT_MIGRATED",
        "Таблица подписей не создана: нужна миграция 20261207170000_diagnosticum_caption_points.sql",
        503,
        rid,
      );
      return c.json(body, status as 503);
    }
    console.error("[diagnosticum:caption-points:read]", readError.message, rid);
    const { body, status } = fail("DB_UNAVAILABLE", "Не удалось прочитать подписи", 503, rid);
    return c.json(body, status as 503);
  }

  // 1) upsert: добавить новые и обновить координаты существующих (id сохраняется).
  let saved: PointRow[] = [];
  if (parsed.points.length > 0) {
    const rows = parsed.points.map((point) => ({ card_key: cardKey, ...point }));
    const { data, error } = await db
      .from("caption_points")
      .upsert(rows, { onConflict: "card_key,caption_text" })
      .select(COLUMNS);
    if (error) {
      console.error("[diagnosticum:caption-points:upsert]", error.message, rid);
      const denied = String(error.code || "") === RLS_DENIED;
      const { body, status } = fail(
        denied ? "FORBIDDEN" : "DB_UNAVAILABLE",
        denied ? "Запись подписей запрещена политикой доступа" : "Не удалось сохранить подписи",
        denied ? 403 : 503,
        rid,
      );
      return c.json(body, status as (403 | 503));
    }
    saved = (data || []) as PointRow[];
  }

  // 2) удалить подписи, которых больше нет в присланном наборе.
  const keep = new Set(parsed.points.map((point) => point.caption_text));
  const stale = (existing || [])
    .filter((row: { caption_text: string }) => !keep.has(String(row.caption_text)))
    .map((row: { id: string }) => String(row.id));
  if (stale.length > 0) {
    const { error } = await db.from("caption_points").delete().in("id", stale);
    if (error) {
      console.error("[diagnosticum:caption-points:delete]", error.message, rid);
      const denied = String(error.code || "") === RLS_DENIED;
      const { body, status } = fail(
        denied ? "FORBIDDEN" : "DB_UNAVAILABLE",
        denied ? "Удаление подписей запрещено политикой доступа" : "Подписи сохранены не полностью",
        denied ? 403 : 503,
        rid,
      );
      return c.json(body, status as (403 | 503));
    }
  }

  return c.json(
    ok(
      { card_key: cardKey, points: saved.map(publicPoint), saved: saved.length, deleted: stale.length, migrated: true },
      rid,
    ),
  );
});

export default captionPoints;
