import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { UUID, getCallerRoles } from "./shared";

import type { LabsRouter } from "./types";

export function registerResultRoutes(labs: LabsRouter) {
labs.get("/:sessionId/results", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase"), user = c.get("user");
  const sessionId = String(c.req.param("sessionId") || "");

  if (!UUID.test(sessionId)) {
    return c.json(fail("VALIDATION_ERROR", "Некорректный ID сессии", 422, rid), 422);
  }

  try {
    const { data: session, error } = await db
      .from("lab_sessions")
      .select("user_id,status,progress_pct,metadata")
      .eq("id", sessionId)
      .maybeSingle();

    if (error || !session) {
      return c.json(fail("NOT_FOUND", "Сессия не найдена", 404, rid), 404);
    }

    // Свои результаты — всегда; чужие — только преподавателю и выше.
    const ownerId = String((session as any).user_id);
    if (ownerId !== user.id) {
      const roles = await getCallerRoles(db, user.id);
      if (!roles.some((r: string) => ["teacher", "moderator", "admin"].includes(r))) {
        return c.json(fail("FORBIDDEN", "Доступ только к своим или своим студентам", 403, rid), 403);
      }
    }

    const { data: checkpoints } = await db
      .from("laboratory_checkpoints")
      .select("id,checkpoint_order,checkpoint_type,title,max_points")
      .eq("session_id", sessionId)
      .order("checkpoint_order", { ascending: true });

    const ids = (checkpoints || []).map((row: any) => row.id);
    // Раньше здесь стояло .eq("checkpoint_id", sessionId) — сравнение id
    // вопроса с id сессии, поэтому список всегда был пустым.
    const { data: results, error: resultsError } = ids.length
      ? await db
          .from("laboratory_results")
          .select("id,checkpoint_id,user_id,score,max_score,percent_correct,is_correct,feedback,grading_status,version,submitted_at,user_answers")
          .eq("user_id", ownerId)
          .in("checkpoint_id", ids)
          .order("submitted_at", { ascending: true })
      : { data: [] as any[], error: null };

    if (resultsError) {
      console.error("[labs:results]", resultsError);
      return c.json(fail("RESULTS_UNAVAILABLE", "Результаты недоступны", 503, rid), 503);
    }

    const byCheckpoint = new Map<string, any>((results || []).map((row: any) => [String(row.checkpoint_id), row]));
    const items = (checkpoints || []).map((cp: any) => {
      const result = byCheckpoint.get(String(cp.id)) || null;
      return {
        checkpoint_id: cp.id,
        order: cp.checkpoint_order,
        type: cp.checkpoint_type,
        title: cp.title,
        max_points: Number(cp.max_points || 0),
        answered: Boolean(result),
        is_correct: result ? Boolean(result.is_correct) : null,
        score: result ? Number(result.score || 0) : null,
        feedback: result?.feedback ?? null,
        grading_status: result?.grading_status ?? null,
      };
    });

    const answered = items.filter((item) => item.answered).length;
    const score = (results || []).reduce((sum: number, row: any) => sum + Number(row.score || 0), 0);
    const maxScore = (checkpoints || []).reduce((sum: number, row: any) => sum + Number(row.max_points || 0), 0);

    return c.json(ok({
      results: results || [],
      items,
      summary: {
        total: items.length,
        answered,
        score,
        max_score: maxScore,
        percent: maxScore > 0 ? Math.round((score / maxScore) * 100) : 0,
      },
      session,
    }, rid));
  } catch (error) {
    console.error("[labs:results]", error);
    return c.json(fail("RESULTS_UNAVAILABLE", "Результаты недоступны", 503, rid), 503);
  }
});
}
