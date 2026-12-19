import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, requireAdmin, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";

/**
 * У-773: «Предложить исправление» из вопроса — вынесено из routes/questions.ts
 * (бюджет файла маршрутов ≤ 400 строк). Монтируется на /questions рядом с
 * questions: POST /:id/suggest-fix (requireAuth) и GET /:id/fixes (requireAdmin).
 */
const fixes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// У-773: «Предложить исправление» из вопроса. Студент присылает не жалобу, а
// готовое значение поля (текст вопроса, вариант, эталон, объяснение). Строка
// ложится в question_fixes (RLS: вставка только от своего user_id), статус
// 'open' — разбирает администратор. GET /:id/fixes отдаёт список админу.
const FIX_FIELDS = ["text", "option", "answer", "explanation"] as const;
type FixField = (typeof FIX_FIELDS)[number];

fixes.post("/:id/suggest-fix", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const supabase = c.get("supabase");
  const id = c.req.param("id") || "";
  if (!UUID.test(id)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный ID вопроса", 422, rid);
    return c.json(body, status as 422);
  }
  let payload: any = {};
  try { payload = await c.req.json(); } catch {}
  const field = String(payload?.field || "").trim();
  if (!FIX_FIELDS.includes(field as FixField)) {
    const { body, status } = fail("VALIDATION_ERROR", "field должен быть одним из: text, option, answer, explanation", 422, rid);
    return c.json(body, status as 422);
  }
  const proposed = String(payload?.proposed ?? "").trim().slice(0, 4000);
  if (!proposed) {
    const { body, status } = fail("VALIDATION_ERROR", "proposed обязателен", 422, rid);
    return c.json(body, status as 422);
  }
  let optionIndex: number | null = null;
  if (field === "option") {
    const raw = payload?.optionIndex ?? payload?.option_index;
    const parsed = Number(raw);
    if (raw === undefined || raw === null || raw === "" || !Number.isInteger(parsed) || parsed < 0) {
      const { body, status } = fail("VALIDATION_ERROR", "optionIndex обязателен для field=option и должен быть целым ≥ 0", 422, rid);
      return c.json(body, status as 422);
    }
    optionIndex = parsed;
  }
  const comment = String(payload?.comment ?? "").trim().slice(0, 2000) || null;
  try {
    const { data, error } = await supabase
      .from("question_fixes")
      .insert({ question_id: id, user_id: user.id, field, option_index: optionIndex, proposed, comment, status: "open" })
      .select("id")
      .maybeSingle();
    if (error) {
      const { body, status } = fail("DB_UNAVAILABLE", "Не удалось отправить исправление", 503, rid);
      return c.json(body, status as 503);
    }
    return c.json(ok({ id: data?.id ?? null, submitted: true }, rid), 201);
  } catch {
    const { body, status } = fail("DB_UNAVAILABLE", "Не удалось отправить исправление", 503, rid);
    return c.json(body, status as 503);
  }
});

fixes.get("/:id/fixes", requireAdmin, async (c) => {
  const rid = requestId();
  const id = c.req.param("id") || "";
  if (!UUID.test(id)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный ID вопроса", 422, rid);
    return c.json(body, status as 422);
  }
  const readDb = createServiceClient(c.env) ?? c.get("supabase");
  try {
    const { data, error } = await readDb
      .from("question_fixes")
      .select("id,question_id,user_id,field,option_index,proposed,comment,status,created_at")
      .eq("question_id", id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return c.json(ok({ items: data || [] }, rid));
  } catch {
    const { body, status } = fail("DB_UNAVAILABLE", "Предложения исправлений недоступны", 503, rid);
    return c.json(body, status as 503);
  }
});

export default fixes;
