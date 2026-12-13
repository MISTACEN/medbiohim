import { requireAuth } from "../../middleware/auth";
import { ok, requestId } from "../../lib/response";
import { CONTENT_MODERATORS, UUID, error, hasRole, type AdminApp } from "./shared";

/**
 * Кейсы (механика №5 из матрицы «Решу ЕГЭ»): админ-маршруты.
 *
 * Контент кейса — работа кафедры, поэтому сервер даёт только инструмент:
 * собрать условие из уже существующих вопросов банка и опубликовать его.
 * Студенческая выдача живёт отдельно — условие подмешивается в вопросы
 * практики и попытки через lib/cases.ts.
 */
export function registerCases(admin: AdminApp) {
  admin.get("/cases", requireAuth, async (c) => {
    const rid = requestId();
    if (!(await hasRole(c, CONTENT_MODERATORS))) return error(c, rid, 403, "FORBIDDEN", "Недостаточно прав");
    const { data, error: dbError } = await c
      .get("supabase")
      .from("cases")
      .select("id,subject_id,title,is_published,created_at,case_questions(question_id,position)")
      .order("created_at", { ascending: false })
      .limit(100);
    if (dbError) return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось прочитать кейсы");
    return c.json(ok({ items: data ?? [] }, rid));
  });

  admin.post("/cases", requireAuth, async (c) => {
    const rid = requestId();
    if (!(await hasRole(c, CONTENT_MODERATORS))) return error(c, rid, 403, "FORBIDDEN", "Недостаточно прав");
    let payload: any = {};
    try { payload = await c.req.json(); } catch {}
    const title = String(payload?.title ?? "").trim();
    const stem = String(payload?.stem ?? "").trim();
    const subjectId = String(payload?.subject_id ?? "").trim();
    const questionIds = Array.isArray(payload?.question_ids)
      ? Array.from(new Set(payload.question_ids.map((id: unknown) => String(id)).filter((id: string) => UUID.test(id))))
      : [];
    if (title.length < 3) return error(c, rid, 422, "VALIDATION_ERROR", "Нужен заголовок кейса");
    if (stem.length < 20) return error(c, rid, 422, "VALIDATION_ERROR", "Условие кейса короче 20 символов");
    if (questionIds.length < 2) return error(c, rid, 422, "VALIDATION_ERROR", "В кейсе должно быть минимум 2 вопроса");
    if (subjectId && !UUID.test(subjectId)) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный предмет");

    const supabase = c.get("supabase");
    const { data: created, error: createError } = await supabase
      .from("cases")
      .insert({ title, stem, subject_id: subjectId || null, is_published: Boolean(payload?.is_published ?? false) })
      .select("id")
      .single();
    if (createError || !created?.id) return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось создать кейс");

    const rows = questionIds.map((questionId, position) => ({ case_id: created.id, question_id: questionId, position }));
    const { error: linkError } = await supabase.from("case_questions").insert(rows);
    if (linkError) {
      // Кейс без вопросов не нужен: чистим, чтобы не копить пустые условия.
      await supabase.from("cases").delete().eq("id", created.id);
      return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось привязать вопросы");
    }
    return c.json(ok({ id: created.id, questions: rows.length }, rid), 201);
  });

  admin.patch("/cases/:id", requireAuth, async (c) => {
    const rid = requestId();
    if (!(await hasRole(c, CONTENT_MODERATORS))) return error(c, rid, 403, "FORBIDDEN", "Недостаточно прав");
    const id = String(c.req.param("id") ?? "");
    if (!UUID.test(id)) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный кейс");
    let payload: any = {};
    try { payload = await c.req.json(); } catch {}
    const patch: Record<string, unknown> = {};
    if (typeof payload?.title === "string") patch.title = payload.title.trim();
    if (typeof payload?.stem === "string") patch.stem = payload.stem.trim();
    if (typeof payload?.is_published === "boolean") patch.is_published = payload.is_published;
    if (!Object.keys(patch).length) return error(c, rid, 422, "VALIDATION_ERROR", "Нечего менять");
    const { error: dbError } = await c.get("supabase").from("cases").update(patch).eq("id", id);
    if (dbError) return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось обновить кейс");
    return c.json(ok({ updated: true }, rid));
  });
}
