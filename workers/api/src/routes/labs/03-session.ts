import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { UUID, labsQuery, getCallerRoles } from "./shared";

import type { LabsRouter } from "./types";

export function registerSessionRoutes(labs: LabsRouter) {
labs.get("/:sessionId", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase");
  const sessionId = String(c.req.param("sessionId") || "");
  
  if (!UUID.test(sessionId)) {
    return c.json(fail("VALIDATION_ERROR", "Некорректный ID сессии", 422, rid), 422);
  }
  
  try {
    const user = c.get("user");
    // Сервисный клиент читает таблицу в обход RLS, поэтому для не-staff
    // выборка сразу ограничена владельцем: чужая сессия неотличима от 404.
    const roles = await getCallerRoles(db, user.id);
    const isStaff = roles.some(r => ["teacher", "moderator", "admin"].includes(r));
    const { data: session, error: sessionError } = await labsQuery(c, (client) => {
      const query = client
        .from("lab_sessions")
        .select("*")
        .eq("id", sessionId);
      return (isStaff ? query : query.eq("user_id", user.id)).maybeSingle();
    });

    if (sessionError || !session) {
      return c.json(fail("NOT_FOUND", "Сессия лабораторной не найдена", 404, rid), 404);
    }
    
    // Get all checkpoints for this session
    const { data: checkpoints, error: cpError } = await labsQuery(c, (client) => client
      .from("laboratory_checkpoints")
      .select("*")
      .eq("session_id", sessionId)
      .order("checkpoint_order", { ascending: true }));
    
    if (cpError) {
      console.error("[labs:details]", cpError);
      return c.json(fail("DB_UNAVAILABLE", "Данные лабораторий недоступны", 503, rid), 503);
    }
    
    // Get existing results for each checkpoint
    const checkpointIds = (checkpoints as any[] | null)?.map((item: any) => item.id) || [];
    let existingResults: any[] = [];
    if (checkpointIds.length) {
      const { data: results, error: resultError } = await labsQuery(c, (client) => client
        .from("laboratory_results")
        .select("*")
        .in("checkpoint_id", checkpointIds)
        .eq("user_id", user.id));
      
      if (!resultError) {
        existingResults = results || [];
      }
    }
    
    const checkpointsWithResults = checkpoints?.map((cp: any) => {
      const result = existingResults.find((row: any) => row.checkpoint_id === cp.id);
      return {
        ...cp,
        has_result: !!result,
        score: result?.score || null,
        max_score: result?.max_score || cp.max_points || null,
        // Вердикт и объяснение нужны карточке: без них студент видел «Проверено» без результата.
        is_correct: result ? Boolean(result.is_correct) : null,
        feedback: result?.feedback ?? null,
        grading_status: result?.grading_status || null
      };
    }) || [];
    
    return c.json(ok({ 
      session, 
      checkpoints: checkpointsWithResults,
      summary: {
        total: checkpointsWithResults.length,
        completed: checkpointsWithResults.filter((row: any) => row.has_result).length,
        progress_pct: session.progress_pct
      }
    }, rid));
  } catch (error) {
    console.error("[labs:details]", error);
    return c.json(fail("LAB_DETAILS_UNAVAILABLE", "Данные лабораторий недоступны", 503, rid), 503);
  }
});
}
