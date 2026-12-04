import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";

import { UUID } from "./shared";
import { planSubmission } from "./submit-plan";

import type { HomeworkRouter } from "./types";

export function registerSubmitRoutes(homework: HomeworkRouter) {
homework.post("/:id/submit", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const db = c.get("supabase");
  const id = (c.req.param("id") ?? "");
  if (!UUID.test(id)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный ID задания", 422, rid);
    return c.json(body, status as 422);
  }
  let payload: Record<string, unknown>;
  try { payload = await c.req.json(); } catch {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный JSON", 400, rid);
    return c.json(body, status as 400);
  }
  const textAnswer = payload.text_answer == null ? (payload.content ?? payload.body ?? null) : payload.text_answer;
  if (textAnswer !== null && String(textAnswer).length > 50000) {
    const { body, status } = fail("PAYLOAD_TOO_LARGE", "Ответ слишком длинный", 413, rid);
    return c.json(body, status as 413);
  }
  const fileId = payload.file_id == null || payload.file_id === "" ? null : String(payload.file_id);
  if (fileId && !UUID.test(fileId)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный file_id", 422, rid);
    return c.json(body, status as 422);
  }
  try {
    const { data: task, error: taskError } = await db.from("homeworks")
      .select("id,group_id,status,created_by").eq("id", id).maybeSingle();
    if (taskError) throw taskError;
    if (!task) {
      const { body, status } = fail("NOT_FOUND", "Задание не найдено", 404, rid);
      return c.json(body, status as 404);
    }
    if (!task.group_id && String(task.created_by || "") !== user.id) {
      const { body, status } = fail("FORBIDDEN", "Личное задание недоступно для сдачи другим пользователям", 403, rid);
      return c.json(body, status as 403);
    }
    if (task.group_id) {
      const { data: membership, error: membershipError } = await db.from("group_memberships")
        .select("group_id").eq("user_id", user.id).eq("group_id", task.group_id).eq("is_active", true).limit(1);
      if (membershipError) throw membershipError;
      if (!membership?.length) {
        const { body, status } = fail("FORBIDDEN", "Задание недоступно в вашей учебной группе", 403, rid);
        return c.json(body, status as 403);
      }
    }
    if (fileId) {
      const { data: file, error: fileError } = await db.from("files").select("id,uploaded_by").eq("id", fileId).maybeSingle();
      if (fileError) throw fileError;
      if (!file || String(file.uploaded_by || "") !== user.id) {
        const { body, status } = fail("FORBIDDEN", "Файл недоступен в контексте этого задания", 403, rid);
        return c.json(body, status as 403);
      }
    }
    const { data: existing, error: existingError } = await db.from("homework_submissions")
      .select("id,status").eq("homework_id", id).eq("user_id", user.id).order("created_at", { ascending: false }).limit(10);
    if (existingError) throw existingError;
    // B-161: пока работа ждёт проверки, «Сдать заново» обновляет ту же сдачу.
    // Иначе вторая повторная сдача получала 409, хотя первая уже прошла.
    const plan = planSubmission((existing || []) as Array<{ id?: unknown; status?: unknown }>);
    if (plan.action === "update") {
      const { data: updated, error: updateError } = await db.from("homework_submissions")
        .update({
          text_answer: textAnswer == null ? null : String(textAnswer),
          file_id: fileId,
          status: "submitted",
          submitted_at: new Date().toISOString(),
          grade: null,
          teacher_comment: null,
        })
        .eq("id", plan.id)
        .eq("user_id", user.id)
        .select("*")
        .maybeSingle();
      if (updateError) throw updateError;
      if (!updated) throw new Error("submission not returned");
      return c.json(ok({ submission: updated, resubmitted: true }, rid), 200);
    }
    const inserted = await db.from("homework_submissions").insert({
      homework_id: id, user_id: user.id, text_answer: textAnswer == null ? null : String(textAnswer),
      file_id: fileId, status: "submitted", submitted_at: new Date().toISOString(),
    }).select("*").maybeSingle();
    if (inserted.error) {
      // Старая схема держит UNIQUE(homework_id, user_id): вместо 503
      // перезаписываем существующую сдачу той же новой версией.
      if (String((inserted.error as { code?: string }).code || "") !== "23505") throw inserted.error;
      const { data: fallback, error: fallbackError } = await db.from("homework_submissions")
        .update({
          text_answer: textAnswer == null ? null : String(textAnswer),
          file_id: fileId,
          status: "submitted",
          submitted_at: new Date().toISOString(),
          grade: null,
          teacher_comment: null,
        })
        .eq("homework_id", id)
        .eq("user_id", user.id)
        .select("*")
        .maybeSingle();
      if (fallbackError) throw fallbackError;
      if (!fallback) throw new Error("submission not returned");
      return c.json(ok({ submission: fallback, resubmitted: true }, rid), 200);
    }
    if (!inserted.data) throw new Error("submission not returned");
    return c.json(ok({ submission: inserted.data }, rid), 201);
  } catch (error) {
    console.error("[homework:submit]", error);
    const { body, status } = fail("SUBMISSION_FAILED", "Не удалось отправить работу", 503, rid);
    return c.json(body, status as 503);
  }
});

homework.post("/:id/progress", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const supabase = c.get("supabase");
  const id = (c.req.param("id") ?? "");
  let payload: { progress?: number; status?: string; completed?: boolean; done?: boolean } = {};
  try { payload = await c.req.json(); } catch {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный JSON", 400, rid);
    return c.json(body, status as 400);
  }
  // Клиент (setHomeworkDone) шлёт { done }, старый контракт — { completed }.
  // Раньше `done` молча игнорировался: «выполнено» сохранялось как progress=0
  // и completed=false, то есть личная отметка студента не записывалась вообще.
  const completedFlag = typeof payload.completed === "boolean" ? payload.completed : payload.done;
  const progress = payload.progress ?? (completedFlag === true ? 100 : 0);
  if (!Number.isFinite(progress) || progress < 0 || progress > 100) {
    const { body, status } = fail("VALIDATION_ERROR", "progress должен быть числом от 0 до 100", 422, rid);
    return c.json(body, status as 422);
  }
  try {
    // У homework_progress нет колонки status (см. planner.ts): запись с ней
    // падала на уровне PostgREST, и отметка «выполнено» не сохранялась ни у
    // кого. Пишем только реальные колонки.
    const { data, error } = await supabase.from("homework_progress").upsert({
      homework_id: id, user_id: user.id, progress, completed: completedFlag ?? progress >= 100,
      updated_at: new Date().toISOString(),
    }, { onConflict: "homework_id,user_id" }).select("homework_id,completed,submitted_at").maybeSingle();
    if (error) {
      const { body, status } = fail("DB_UNAVAILABLE", "Не удалось сохранить прогресс", 503, rid);
      return c.json(body, status as 503);
    }
    // Фаза 5: отметка по ДЗ — событие ленты.
    const { logActivity } = await import("../../lib/activity");
    await logActivity(c.env, {
      userId: user.id,
      kind: "homework_marked",
      refId: id,
      payload: { progress, completed: (data as any)?.completed === true },
    });
    return c.json(ok(data, rid));
  } catch {
    const { body, status } = fail("DB_UNAVAILABLE", "Не удалось сохранить прогресс", 503, rid);
    return c.json(body, status as 503);
  }
});
}
