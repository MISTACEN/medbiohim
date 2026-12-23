import { Hono } from "hono";
import type { Env } from "../env";
import { fail, ok, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";
import { confidenceCounts } from "../lib/confidence";

/**
 * Уровни уверенности по теме (Том II, п.4.1): узнавание / воспроизведение /
 * применение — по сохранённому полю `user_question_states.confidence`.
 * Только чтение; на выдачу вопросов уровни пока не влияют.
 *
 * Отдельный файл, а не questions-practice.ts: у того бюджет 400 строк, и он уже
 * под потолком.
 */
const confidence = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

confidence.get("/confidence", requireAuth, async (c) => {
  const rid = requestId();
  const topicId = String(c.req.query("topic_id") || "").trim();
  if (!UUID.test(topicId)) {
    const { body, status } = fail("VALIDATION_ERROR", "topic_id required", 422, rid);
    return c.json(body, status as 422);
  }
  try {
    const db = createServiceClient(c.env) ?? c.get("supabase");
    // Источник — сохранённый уровень (`user_question_states.confidence`), тот же,
    // что пишет маршрут ответа. SQL-функция по истории попыток считала то же
    // число по-другому, и два ответа на один вопрос расходились.
    const { data: states, error } = await db
      .from("user_question_states")
      .select("question_id,confidence,questions!inner(topic_id)")
      .eq("user_id", c.get("user").id)
      .eq("questions.topic_id", topicId)
      .eq("questions.is_published", true)
      .is("questions.archived_at", null);
    if (error) throw error;
    const rows = ((states || []) as any[]).map((row) => ({ confidence: row.confidence }));
    const counts = confidenceCounts(rows);
    const { count: total } = await db
      .from("questions")
      .select("id", { count: "exact", head: true })
      .eq("topic_id", topicId)
      .eq("is_published", true)
      .is("archived_at", null);
    return c.json(ok({ ...counts, total: Number(total ?? 0) }, rid));
  } catch (error) {
    console.error("[questions:confidence]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Уровни недоступны", 503, rid);
    return c.json(body, status as 503);
  }
});

export default confidence;
