import { Hono } from "hono";
import type { Env } from "../env";
import { fail, ok, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";

/**
 * Уровни уверенности по теме (Том II, п.4.1): узнавание / воспроизведение /
 * применение. Только чтение — считает SQL-функция medbiohim_confidence_levels
 * по фактам попыток; на выдачу вопросов уровни пока не влияют.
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
    const { data, error } = await db.rpc("medbiohim_confidence_levels", {
      p_user: c.get("user").id,
      p_topic: topicId,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    return c.json(ok({
      recognition: Number(row?.recognition ?? 0),
      reproduction: Number(row?.reproduction ?? 0),
      application: Number(row?.application ?? 0),
      solved: Number(row?.solved ?? 0),
      total: Number(row?.total ?? 0),
    }, rid));
  } catch (error) {
    console.error("[questions:confidence]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Уровни недоступны", 503, rid);
    return c.json(body, status as 503);
  }
});

export default confidence;
