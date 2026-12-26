/**
 * У-503: Очередь ручной проверки спорных вопросов (перепроверка против разбора).
 * Минимальный API-эндпоинт для фиксации и просмотра спорных вопросов,
 * требующих ручной проверки экспертом кафедры.
 */
import { Hono } from "hono";
import type { Env } from "../../env";
import { ok, fail, requestId } from "../../lib/response";
import { requireAuth, type AuthVariables } from "../../middleware/auth";
import { rateLimit } from "../../lib/redis";
import { createServiceClient } from "../../lib/supabase";

const disputed = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

/**
 * POST /ai/disputed — добавить спорный вопрос в очередь ручной проверки.
 * Студент или система фиксируют расхождение между перепроверкой арбитра и разбором.
 */
disputed.post("/disputed", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const rl = await rateLimit(c.env, `ai:disputed:${user.id}`, 20, 300);
  if (!rl.allowed) {
    const { body, status } = fail("RATE_LIMIT", "Слишком много запросов на отправку спорных вопросов. Подождите.", 429, rid);
    return c.json(body, status as 429);
  }

  let payload: { question_id?: string; dispute_reason?: string; ai_verdict?: unknown; breakdown_verdict?: unknown } = {};
  try {
    payload = await c.req.json();
  } catch {
    const { body, status } = fail("VALIDATION", "Некорректный JSON", 400, rid);
    return c.json(body, status as 400);
  }

  const questionId = String(payload.question_id || "").trim();
  const disputeReason = String(payload.dispute_reason || "").trim().slice(0, 2000);
  // Вердикты — служебный слепок, а не хранилище произвольного JSON от клиента:
  // без потолка строка в jsonb раздувается в пределах rate-limit.
  const boundedVerdict = (value: unknown) => {
    const raw = JSON.stringify(value ?? {});
    return raw.length <= 4000 ? (value ?? {}) : { truncated: true, preview: raw.slice(0, 1000) };
  };
  if (!questionId || !disputeReason) {
    const { body, status } = fail("VALIDATION", "Нужны question_id и dispute_reason", 400, rid);
    return c.json(body, status as 400);
  }

  const supabase = createServiceClient(c.env);
  if (!supabase) {
    const { body, status } = fail("DB_UNAVAILABLE", "Сервисный доступ к базе не настроен", 503, rid);
    return c.json(body, status as 503);
  }

  // Сервисный клиент обходит RLS, поэтому ссылку на вопрос проверяем сами:
  // иначе в очередь можно положить любую строку, включая черновики и чужие предметы.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(questionId)) {
    const { body, status } = fail("VALIDATION", "question_id должен быть UUID", 400, rid);
    return c.json(body, status as 400);
  }
  // Сетевой сбой/исключение клиента — честный 503 DB_ERROR, а не сырой 500 (F15).
  let question: { id?: string } | null = null;
  let questionError: { message?: string } | null = null;
  try {
    const checked = await supabase
      .from("questions")
      .select("id")
      .eq("id", questionId)
      .eq("is_published", true)
      .is("archived_at", null)
      .maybeSingle();
    question = checked.data;
    questionError = checked.error;
  } catch (dbError) {
    console.error("[ai:disputed:question]", dbError instanceof Error ? dbError.message : String(dbError));
    const { body, status } = fail("DB_ERROR", "Не удалось проверить вопрос", 503, rid);
    return c.json(body, status as 503);
  }
  if (questionError) {
    const { body, status } = fail("DB_ERROR", "Не удалось проверить вопрос", 503, rid);
    return c.json(body, status as 503);
  }
  if (!question) {
    const { body, status } = fail("NOT_FOUND", "Вопрос не найден среди опубликованных", 404, rid);
    return c.json(body, status as 404);
  }

  // Запись в таблицу disputed_question_queue (структура данных У-503)
  let inserted: { data: any; error: { message?: string } | null };
  try {
    inserted = await supabase
      .from("disputed_question_queue")
      .insert({
        question_id: questionId,
        user_id: user.id,
        dispute_reason: disputeReason,
        ai_verdict: boundedVerdict(payload.ai_verdict),
        breakdown_verdict: boundedVerdict(payload.breakdown_verdict),
        status: "pending",
        created_at: new Date().toISOString(),
      })
      .select("id,question_id,status,created_at")
      .maybeSingle();
  } catch (dbError) {
    console.error("[ai:disputed:insert]", dbError instanceof Error ? dbError.message : String(dbError));
    const { body, status } = fail("DB_ERROR", "Не удалось сохранить спорный вопрос в очередь", 503, rid);
    return c.json(body, status as 503);
  }
  const { data, error } = inserted;

  if (error) {
    console.error("[ai:disputed:insert]", error.message);
    // Если таблица ещё не создана миграцией, возвращаем понятную ошибку без падения воркера
    const { body, status } = fail("DB_ERROR", "Не удалось сохранить спорный вопрос в очередь", 503, rid);
    return c.json(body, status as 503);
  }

  return c.json(ok({ disputed: data ?? { question_id: questionId, status: "pending" } }, rid), 201);
});

/**
 * GET /ai/disputed — просмотр очереди спорных вопросов.
 */
disputed.get("/disputed", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const supabase = c.get("supabase");

  let listed: { data: any; error: { message?: string } | null };
  try {
    listed = await supabase
      .from("disputed_question_queue")
      .select("id,question_id,dispute_reason,ai_verdict,breakdown_verdict,status,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50);
  } catch (dbError) {
    console.error("[ai:disputed:list]", dbError instanceof Error ? dbError.message : String(dbError));
    const { body, status } = fail("DB_ERROR", "Не удалось загрузить очередь спорных вопросов", 503, rid);
    return c.json(body, status as 503);
  }
  const { data, error } = listed;

  if (error) {
    console.error("[ai:disputed:list]", error.message);
    const { body, status } = fail("DB_ERROR", "Не удалось загрузить очередь спорных вопросов", 503, rid);
    return c.json(body, status as 503);
  }

  return c.json(ok({ items: data || [] }, rid));
});

export default disputed;
