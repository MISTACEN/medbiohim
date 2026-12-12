import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { UUID } from "./shared";
import { createServiceClient } from "../../lib/supabase";

import type { LabsRouter } from "./types";

export function registerFinishRoutes(labs: LabsRouter) {
labs.post("/:sessionId/finish", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase"), user = c.get("user");
  const sessionId = String(c.req.param("sessionId") || "");

  if (!UUID.test(sessionId)) {
    return c.json(fail("VALIDATION_ERROR", "Некорректный ID сессии", 422, rid), 422);
  }

  try {
    const { data: session, error } = await db
      .from("lab_sessions")
      .select("user_id,status")
      .eq("id", sessionId)
      .maybeSingle();

    if (error || !session) {
      return c.json(fail("NOT_FOUND", "Сессия не найдена", 404, rid), 404);
    }

    if (String((session as any).user_id) !== user.id) {
      return c.json(fail("FORBIDDEN", "Нельзя завершить чужую сессию", 403, rid), 403);
    }

    if (String((session as any).status) === "completed") {
      return c.json(fail("BAD_REQUEST", "Сессия уже завершена", 400, rid), 400);
    }

    // Итог считаем по ответам: балл, процент и прогресс.
    const { data: checkpoints } = await db
      .from("laboratory_checkpoints")
      .select("id,max_points")
      .eq("session_id", sessionId);
    const ids = (checkpoints || []).map((row: any) => row.id);
    const { data: results } = ids.length
      ? await db.from("laboratory_results").select("checkpoint_id,score,max_score,is_correct").eq("user_id", user.id).in("checkpoint_id", ids)
      : { data: [] as any[] };

    const total = ids.length;
    const answered = results?.length || 0;
    const score = (results || []).reduce((sum: number, row: any) => sum + Number(row.score || 0), 0);
    const maxScore = (checkpoints || []).reduce((sum: number, row: any) => sum + Number(row.max_points || 0), 0) || 0;
    const percent = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
    const progress = total ? Math.round((answered / total) * 100) : 0;
    const now = new Date().toISOString();

    const { data: updated, error: updateError } = await db
      .from("lab_sessions")
      .update({
        status: "completed",
        completed_at: now,
        last_updated_at: now,
        progress_pct: progress,
        metadata: { summary: { total, answered, score, max_score: maxScore, percent } },
      })
      .eq("id", sessionId)
      .select()
      .single();

    if (updateError) {
      console.error("[labs:finish]", updateError);
      return c.json(fail("FINISH_FAILED", "Не удалось завершить сессию", 503, rid), 503);
    }

    // XP за зачтённую лабораторную: 25 баллов, один раз на сессию (ref_id =
    // id сессии). Дубль гасим по 23505 — уникальный индекс xp_events_ref_once.
    const writer = createServiceClient(c.env);
    if (writer) {
      const { error: xpError } = await writer.from("xp_events").insert({
        user_id: user.id,
        kind: "lab",
        points: 25,
        ref_id: sessionId,
      });
      if (xpError && xpError.code !== "23505") console.error("[labs:finish:xp]", xpError);
    }

    // Раньше ответ возвращал объект ДО обновления (status: in_progress) —
    // страница показывала «завершено», а в теле висело старое состояние.
    return c.json(ok({
      message: "Сессия завершена",
      session: updated,
      summary: { total, answered, score, max_score: maxScore, percent },
    }, rid));
  } catch (error) {
    console.error("[labs:finish]", error);
    return c.json(fail("FINISH_FAILED", "Не удалось завершить сессию", 503, rid), 503);
  }
});
}
