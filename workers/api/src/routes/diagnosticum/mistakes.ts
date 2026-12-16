/**
 * GET /diagnosticum/mistakes — очередь повторения ошибок.
 *
 * Вынесено из `session.ts`, чтобы маршрут оставался в бюджете 400 строк.
 * Читаем сервисным клиентом с явным фильтром `user_id`: после миграции
 * `20261216140000_diagnosticum_answer_leak_guard.sql` у `authenticated` нет
 * SELECT на `card_id`/`guide_key` (по ним читался ответ до ответа), а чужая
 * очередь так же неотличима от пустой.
 */
import { Hono } from "hono";
import { ok, fail, requestId } from "../../lib/response";
import { createServiceClient } from "../../lib/supabase";
import { requireAuth, type AuthVariables } from "../../middleware/auth";
import type { Env } from "../../env";
import { isMissingTable, type SupabaseError } from "./shared";

const mistakes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

type MistakeRow = {
  card_id: string | null;
  guide_key: string;
  section: string | null;
  score: number | null;
  created_at: string;
};

mistakes.get("/mistakes", requireAuth, async (c) => {
  const rid = requestId();
  const service = createServiceClient(c.env);
  if (!service) {
    const { body: errorBody, status } = fail("DB_UNAVAILABLE", "Сервис данных недоступен", 503, rid);
    return c.json(errorBody, status as 503);
  }
  const { data, error } = await service
    .from("diagnosticum_attempts")
    .select("card_id,guide_key,section,score,created_at")
    .eq("user_id", c.get("user").id)
    .eq("correct", false)
    // Электронограммы к методичкам не привязаны: в серию по `card_ids` они не
    // попадают (`buildCardSeries` их отбрасывает), поэтому и в очередь повтора
    // им нельзя — иначе «Повторить ошибки» вёл в тупик.
    .neq("mode", "electronogram")
    .not("card_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(60);

  if (error) {
    if (isMissingTable(error as SupabaseError)) {
      return c.json(ok({ items: [], total: 0, migrated: false }, rid));
    }
    console.error("[diagnosticum:mistakes]", error.message, rid);
    const { body: errorBody, status } = fail("DB_UNAVAILABLE", "Очередь повторения недоступна", 503, rid);
    return c.json(errorBody, status as 503);
  }

  // Одна карточка — одна строка, даже если ошибок по ней было несколько.
  const seen = new Set<string>();
  const items: {
    card_id: string;
    guide_key: string;
    section: string;
    score: number | null;
    created_at: string;
  }[] = [];
  for (const row of (data || []) as MistakeRow[]) {
    const cardId = String(row.card_id || "");
    if (!cardId || seen.has(cardId)) continue;
    seen.add(cardId);
    items.push({
      card_id: cardId,
      guide_key: row.guide_key,
      section: String(row.section || ""),
      score: row.score ?? null,
      created_at: row.created_at,
    });
    if (items.length >= 20) break;
  }

  return c.json(ok({ items, total: items.length, migrated: true }, rid));
});

export default mistakes;
