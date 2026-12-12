import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { UUID } from "./shared";
import { gradeAnswer, type GradeSchema, type LabAnswer } from "./grading";

import type { LabsRouter } from "./types";

export function registerCheckpointRoutes(labs: LabsRouter) {
labs.post("/checkpoints/submit", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase"), user = c.get("user");

  let payload: any;
  try {
    payload = await c.req.json();
  } catch {
    return c.json(fail("VALIDATION_ERROR", "Некорректный JSON", 400, rid), 400);
  }

  const checkpointId = payload?.checkpoint_id;
  const userAnswers = payload?.answers;

  if (!checkpointId || !UUID.test(checkpointId)) {
    return c.json(fail("VALIDATION_ERROR", "Некорректный ID вопроса", 422, rid), 422);
  }
  if (!Array.isArray(userAnswers) || userAnswers.length === 0) {
    return c.json(fail("VALIDATION_ERROR", "Нужны ответы на вопрос", 422, rid), 422);
  }

  try {
    // 1. Вопрос → сессия. Раньше здесь был join таблицы сама с собой,
    // запрос падал, и любой ответ заканчивался 503.
    const { data: checkpoint, error: cpError } = await db
      .from("laboratory_checkpoints")
      .select("id,session_id,expected_answer_schema,max_points,checkpoint_type")
      .eq("id", checkpointId)
      .maybeSingle();

    if (cpError || !checkpoint) {
      return c.json(fail("NOT_FOUND", "Вопрос не найден", 404, rid), 404);
    }

    const { data: session, error: sessionError } = await db
      .from("lab_sessions")
      .select("id,user_id,status")
      .eq("id", (checkpoint as any).session_id)
      .maybeSingle();

    if (sessionError || !session) {
      return c.json(fail("NOT_FOUND", "Сессия не найдена", 404, rid), 404);
    }

    // 2. Своя сессия и только активная. Проверки владельца не было вовсе:
    // чужой студент мог отвечать на чужие вопросы.
    if (String((session as any).user_id) !== user.id) {
      return c.json(fail("FORBIDDEN", "Нельзя отвечать в чужой сессии", 403, rid), 403);
    }
    if (String((session as any).status) !== "in_progress") {
      return c.json(fail("FORBIDDEN", "Сессия завершена или остановлена", 403, rid), 403);
    }

    // 3. Проверка ответа по эталону шага (детерминированно, без ИИ).
    const grade = gradeAnswer(
      userAnswers as LabAnswer[],
      (checkpoint as any).expected_answer_schema as GradeSchema | null,
      Number((checkpoint as any).max_points),
    );

    const now = new Date().toISOString();
    const { data: existing } = await db
      .from("laboratory_results")
      .select("id,version")
      .eq("checkpoint_id", checkpointId)
      .eq("user_id", user.id)
      .maybeSingle();

    const payloadRow = {
      user_answers: userAnswers,
      score: grade.score,
      max_score: grade.max_score,
      percent_correct: grade.percent,
      is_correct: grade.is_correct,
      feedback: grade.feedback,
      grading_status: grade.graded ? "auto_graded" : "pending",
      updated_at: now,
    };

    let result: any = null;
    let writeError: any = null;
    if (existing) {
      const { data, error } = await db
        .from("laboratory_results")
        .update({ ...payloadRow, version: Number((existing as any).version || 1) + 1 })
        .eq("id", (existing as any).id)
        .select()
        .single();
      result = data;
      writeError = error;
    } else {
      const { data, error } = await db
        .from("laboratory_results")
        .insert({
          ...payloadRow,
          checkpoint_id: checkpointId,
          user_id: user.id,
          submitted_at: now,
          version: 1,
        })
        .select()
        .single();
      result = data;
      writeError = error;
    }

    if (writeError || !result) {
      console.error("[labs:submit]", writeError);
      return c.json(fail("SUBMIT_FAILED", "Не удалось сохранить ответ", 503, rid), 503);
    }

    // 4. Прогресс сессии — по фактическим ответам, чтобы полоска не врала.
    const { data: allCheckpoints } = await db
      .from("laboratory_checkpoints")
      .select("id")
      .eq("session_id", (session as any).id);
    const total = Array.isArray(allCheckpoints) ? allCheckpoints.length : 0;
    const { data: answered } = await db
      .from("laboratory_results")
      .select("id")
      .eq("user_id", user.id)
      .in("checkpoint_id", (allCheckpoints || []).map((row: any) => row.id));
    const answeredCount = Array.isArray(answered) ? answered.length : 0;
    const progress = total ? Math.round((answeredCount / total) * 100) : 0;
    await db.from("lab_sessions").update({ progress_pct: progress, last_updated_at: now }).eq("id", (session as any).id);

    return c.json(ok({
      result,
      is_new_submission: !existing,
      auto_graded: grade.graded,
      grade,
      progress_pct: progress,
    }, rid));
  } catch (error) {
    console.error("[labs:submit]", error);
    return c.json(fail("SUBMIT_FAILED", "Не удалось сохранить ответ", 503, rid), 503);
  }
});
}
