/**
 * Полный разбор тестового вопроса — один на вопрос, а не на студента.
 *
 * Зачем: экран «Объяснить · ИИ» в тестах собирает промпт на клиенте и каждый
 * раз платит за генерацию. В банке 1816 вопросов, повторы неизбежны, поэтому
 * готовый разбор кладём в `site_content` под ключом `breakdown:<question_id>`
 * и второй раз модель не зовём.
 *
 * GET  /ai/breakdown?question_id=<uuid> — готовый разбор (404, если ещё нет).
 * POST /ai/breakdown {question_id, force?} — вернуть кэш или сгенерировать.
 *
 * Границы:
 *  - только авторизованный студент (requireAuth), как и остальные тесты;
 *  - разбор общий, поэтому в промпт не уходят ни ответ студента, ни его id:
 *    проверка прав и «раскрыт ли эталон» — отдельные запросы к БД;
 *  - незавершённая попытка/сессия подготовки, в которой есть этот вопрос,
 *    эталон не получает: разбор отдаётся только после ответа на вопрос
 *    (строка в `test_preparation_results`) или вне активной попытки — так же,
 *    как клиент показывает «Объяснить · ИИ» лишь после проверки ответа.
 *  - архивный/черновой вопрос (`is_published = false` или `archived_at`
 *    заполнен) разбор не отдаёт ни из кэша, ни свежим — 404, как для
 *    несуществующего вопроса: эталон устарел, а факт существования не раскрываем.
 */
import { Hono } from "hono";

import type { Env } from "../../env";
import { ok, fail, requestId } from "../../lib/response";
import { requireAuth, type AuthVariables } from "../../middleware/auth";
import { createServiceClient } from "../../lib/supabase";
import { rateLimit } from "../../lib/redis";
import { aiDailyQuota, aiQuotaMessage, logAiQuotaRejection } from "../../lib/ai-usage";
import {
  BREAKDOWN_SCHEMA_VERSION,
  BREAKDOWN_SYSTEM_PROMPT,
  breakdownKey,
  breakdownPayload,
  buildBreakdownPrompt,
  isStaleBreakdown,
  normalizeBreakdownRecord,
  snapshotHasQuestion,
  type BreakdownRecord,
} from "../../lib/question-breakdown";
import { accessibleSubjectIds } from "../tests/shared";
import { generateBreakdown } from "./breakdown-ai";
import { requestExecutionContext } from "./helpers/exec-context.ts";
// Shared JavaScript normalizer bundled by Wrangler (same one the tests routes use).
import { normalizeQuestion, publicOptions } from "../../../../../integrations/cloudflare-api/src/question-format.js";

const ai = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * site_content закрыт для студенческой роли: читаем/пишем сервисным ключом,
 * как аттестации и админские документы. Без ключа падаем на клиент пользователя
 * и честно получаем 0 строк — это не повод отдавать 200 с пустым разбором.
 */
function store(c: any) {
  return createServiceClient(c.env) || c.get("supabase");
}

function error(c: any, rid: string, status: number, code: string, message: string) {
  const { body, status: responseStatus } = fail(code, message, status, rid);
  return c.json(body, responseStatus as any);
}

type RevealGate = {
  allowed: boolean;
  reason: "answered" | "open" | "attempt_in_progress" | "preparation_in_progress" | "gate_unavailable";
};

/** Ответ уже сохранён в попытке: клиент в этот момент и показывает разбор. */
async function answeredInAttempt(db: any, attemptId: string, questionId: string): Promise<boolean> {
  const { data, error: dbError } = await db
    .from("test_answers")
    .select("attempt_id")
    .eq("attempt_id", attemptId).eq("question_id", questionId)
    .limit(1);
  if (dbError) throw dbError;
  return (data || []).length > 0;
}

/**
 * Можно ли этому пользователю видеть эталон по этому вопросу.
 *
 * Порядок важен: уже отвеченный вопрос (строка результата подготовки) — это и
 * есть «reveal», после которого клиент показывает разбор ошибки. Только потом
 * смотрим активные попытки: в них вопрос ещё не отвечен, и разбор с эталоном
 * был бы подсказкой. Ошибка БД закрывает доступ (fail closed), а не открывает.
 */
async function revealGate(db: any, userId: string, questionId: string): Promise<RevealGate> {
  try {
    const answered = await db
      .from("test_preparation_results")
      .select("question_id")
      .eq("user_id", userId).eq("question_id", questionId)
      .limit(1);
    if (answered?.error) return { allowed: false, reason: "gate_unavailable" };
    if ((answered?.data || []).length) return { allowed: true, reason: "answered" };

    const attempts = await db
      .from("test_attempts")
      .select("id,question_snapshot")
      .eq("user_id", userId).eq("status", "in_progress")
      .limit(20);
    if (attempts?.error) return { allowed: false, reason: "gate_unavailable" };
    const pending = (attempts?.data || []).filter((row: any) => snapshotHasQuestion(row.question_snapshot, questionId));
    for (const attempt of pending) {
      // Ответ на этот вопрос в активной попытке уже сохранён — эталон раскрыт,
      // как и в интерфейсе (кнопка «Объяснить · ИИ» появляется после проверки).
      if (await answeredInAttempt(db, String(attempt.id), questionId)) return { allowed: true, reason: "answered" };
    }
    if (pending.length) return { allowed: false, reason: "attempt_in_progress" };

    const sessions = await db
      .from("test_preparation_sessions")
      .select("id,question_ids")
      .eq("user_id", userId).eq("status", "in_progress")
      .limit(20);
    if (sessions?.error) return { allowed: false, reason: "gate_unavailable" };
    if ((sessions?.data || []).some((row: any) => snapshotHasQuestion(row.question_ids, questionId))) {
      return { allowed: false, reason: "preparation_in_progress" };
    }

    return { allowed: true, reason: "open" };
  } catch (gateError) {
    console.error("[ai:breakdown:gate]", gateError instanceof Error ? gateError.message : String(gateError));
    return { allowed: false, reason: "gate_unavailable" };
  }
}

function gateResponse(c: any, rid: string, gate: RevealGate) {
  if (gate.reason === "gate_unavailable") {
    return error(c, rid, 503, "BREAKDOWN_GATE_UNAVAILABLE", "Не удалось проверить доступ к разбору");
  }
  const message = gate.reason === "attempt_in_progress"
    ? "Разбор с эталоном откроется после завершения попытки"
    : "Разбор с эталоном откроется после ответа на этот вопрос";
  return error(c, rid, 403, "ANSWER_NOT_REVEALED", message);
}

/** Готовая запись из site_content или null (нет строки / строка не того вида). */
async function readCached(db: any, questionId: string): Promise<{ record: BreakdownRecord | null; failed: boolean }> {
  try {
    const { data, error: dbError } = await db
      .from("site_content")
      .select("key,payload")
      .eq("key", breakdownKey(questionId))
      .maybeSingle();
    if (dbError) {
      console.error("[ai:breakdown:read]", dbError?.message || dbError);
      return { record: null, failed: true };
    }
    return { record: normalizeBreakdownRecord(data?.payload, questionId), failed: false };
  } catch (readError) {
    console.error("[ai:breakdown:read]", readError instanceof Error ? readError.message : String(readError));
    return { record: null, failed: true };
  }
}

/**
 * Живой ли вопрос: `is_published = true AND archived_at IS NULL` — то же
 * условие, что у банка вопросов и у `loadQuestion`.
 *
 * Разбор — это эталон вопроса, поэтому архивный/черновой вопрос его не отдаёт
 * ни из кэша, ни свежим: ответ 404, такой же, как для несуществующего вопроса,
 * — сам факт существования вопроса не раскрываем. Ошибка БД закрывает доступ
 * (fail closed), как и в `revealGate`.
 */
async function liveQuestion(db: any, questionId: string): Promise<{ live: boolean; failed: boolean }> {
  try {
    const { data, error: dbError } = await db
      .from("questions")
      .select("is_published,archived_at")
      .eq("id", questionId)
      .maybeSingle();
    if (dbError) {
      console.error("[ai:breakdown:status]", dbError?.message || dbError);
      return { live: false, failed: true };
    }
    const row: any = data || null;
    return { live: Boolean(row) && row.is_published === true && row.archived_at == null, failed: false };
  } catch (statusError) {
    console.error("[ai:breakdown:status]", statusError instanceof Error ? statusError.message : String(statusError));
    return { live: false, failed: true };
  }
}

async function loadQuestion(db: any, questionId: string) {
  const { data, error: dbError } = await db
    .from("questions")
    .select("id,subject_id,topic_id,type,text,answer,options,explanation,is_published,archived_at,topic:topics(title),subjects(name,slug)")
    .eq("id", questionId)
    .maybeSingle();
  if (dbError) {
    console.error("[ai:breakdown:question]", dbError?.message || dbError);
    return { question: null, failed: true };
  }
  const question: any = data || null;
  if (!question || question.is_published === false || question.archived_at != null) {
    return { question: null, failed: false };
  }
  return { question, failed: false };
}

function related(row: any, key: string) {
  const value = row?.[key];
  return Array.isArray(value) ? value[0] : value;
}

/** question_id приходит в query у GET; у POST — в JSON-теле. */
function questionIdFromQuery(c: any): string {
  return String(c.req.query("question_id") || "").trim();
}

ai.get("/breakdown", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const questionId = questionIdFromQuery(c);
  if (!UUID.test(questionId)) return error(c, rid, 422, "VALIDATION", "Нужен корректный question_id");

  const db = store(c);

  // Статус вопроса — до гейта и до кэша: архивному/черновому вопросу разбор не
  // отдаётся даже готовым из site_content, а 404 не зависит от прав студента.
  const status = await liveQuestion(db, questionId);
  if (status.failed) return error(c, rid, 503, "DB_UNAVAILABLE", "Разбор временно недоступен");
  if (!status.live) return error(c, rid, 404, "NOT_FOUND", "Разбор ещё не готов");

  const gate = await revealGate(db, user.id, questionId);
  if (!gate.allowed) return gateResponse(c, rid, gate);

  const cached = await readCached(db, questionId);
  if (cached.failed) return error(c, rid, 503, "DB_UNAVAILABLE", "Разбор временно недоступен");
  if (!cached.record) return error(c, rid, 404, "NOT_FOUND", "Разбор ещё не готов");

  return c.json(ok({ ...cached.record, cached: true }, rid));
});

ai.post("/breakdown", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const rl = await rateLimit(c.env, `ai:breakdown:${user.id}`, 20, 300);
  if (!rl.allowed) return error(c, rid, 429, "RATE_LIMIT", "Слишком много запросов разбора подряд. Подождите пару минут");

  let payload: { question_id?: unknown; force?: unknown } = {};
  try { payload = await c.req.json(); } catch {
    return error(c, rid, 422, "VALIDATION", "Некорректный JSON");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return error(c, rid, 422, "VALIDATION", "Нужен объект с question_id");
  }
  const questionId = String(payload.question_id || "").trim();
  if (!UUID.test(questionId)) return error(c, rid, 422, "VALIDATION", "Нужен корректный question_id");
  const force = payload.force === true;

  const db = store(c);

  // Разбор архивного/чернового вопроса не отдаём даже готовым из кэша: статус
  // вопроса проверяется до кэш-ветки (и до гейта). 404 — как для несуществующего.
  const status = await liveQuestion(db, questionId);
  if (status.failed) return error(c, rid, 503, "DB_UNAVAILABLE", "Вопрос временно недоступен");
  if (!status.live) return error(c, rid, 404, "NOT_FOUND", "Вопрос не найден или не опубликован");

  // Кэш проверяем до гейта и до квоты: готовый разбор ничего не стоит, но
  // эталон в нём всё равно нельзя отдавать незавершённой попытке.
  const cached = await readCached(db, questionId);
  if (cached.failed) return error(c, rid, 503, "DB_UNAVAILABLE", "Разбор временно недоступен");
  if (cached.record && !force && !isStaleBreakdown(cached.record)) {
    const gate = await revealGate(db, user.id, questionId);
    if (!gate.allowed) return gateResponse(c, rid, gate);
    return c.json(ok({ ...cached.record, cached: true }, rid));
  }

  const gate = await revealGate(db, user.id, questionId);
  if (!gate.allowed) return gateResponse(c, rid, gate);

  const loaded = await loadQuestion(db, questionId);
  if (loaded.failed) return error(c, rid, 503, "DB_UNAVAILABLE", "Вопрос временно недоступен");
  if (!loaded.question) return error(c, rid, 404, "NOT_FOUND", "Вопрос не найден или не опубликован");
  const question: any = loaded.question;

  // Доступ по специальности — как у GET /tests/:id: банк одного факультета не
  // должен отдавать эталоны другому.
  if (question.subject_id) {
    try {
      const allowed = await accessibleSubjectIds(db, user.id, [String(question.subject_id)]);
      if (!allowed.has(String(question.subject_id))) {
        return error(c, rid, 403, "FORBIDDEN", "Этот вопрос недоступен для вашей специальности");
      }
    } catch {
      return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось проверить доступ к предмету");
    }
  }

  // Генерация платная: суточная квота общая с тьютором (как /ai/check-answer),
  // чтобы в журнале ИИ не появлялась фича без миграции CHECK-констрейнта.
  const quota = await aiDailyQuota(c.env, "tutor_chat", user.id);
  if (!quota.allowed) {
    await logAiQuotaRejection(c.env, {
      route: "POST /ai/breakdown",
      feature: "tutor_chat",
      userId: user.id,
      requestId: rid,
    });
    return error(c, rid, 429, "AI_DAILY_LIMIT", aiQuotaMessage(quota, "tutor_chat"));
  }

  const subject = related(question, "subjects");
  const topic = related(question, "topic");
  const normalized = normalizeQuestion({
    type: question.type,
    text: question.text,
    answer: question.answer,
    options: question.options,
  }, { extractTextOptions: true });
  const options = publicOptions(normalized, false).slice(0, 10);
  const prompt = buildBreakdownPrompt({
    question: normalized.text,
    options,
    reference: normalized.answer_display || normalized.answer || "",
    explanation: question.explanation == null ? null : String(question.explanation),
    subjectName: subject?.name ?? null,
    topicTitle: topic?.title ?? null,
  });
  const messages = [
    { role: "system" as const, content: BREAKDOWN_SYSTEM_PROMPT },
    { role: "user" as const, content: prompt },
  ];

  try {
    const generated = await generateBreakdown(c.env, messages, {
      route: "POST /ai/breakdown",
      feature: "tutor_chat",
      userId: user.id,
      subjectSlug: subject?.slug ?? null,
      requestId: rid,
      metadata: { question_id: questionId, cached: false, schema_version: BREAKDOWN_SCHEMA_VERSION },
    }, requestExecutionContext(c));
    const record = breakdownPayload({
      questionId,
      subjectSlug: subject?.slug ?? null,
      markdown: generated.text,
      model: generated.model || null,
    });
    if (!record.markdown) {
      return error(c, rid, 502, "AI_MALFORMED", "ИИ вернул пустой разбор — попробуйте ещё раз");
    }

    // Запись — best effort: разбор уже оплачен, и терять его из-за сбоя
    // site_content нельзя. Клиент видит `stored:false` и получит текст.
    let stored = false;
    try {
      const { error: writeError } = await db
        .from("site_content")
        .upsert({ key: breakdownKey(questionId), payload: record, updated_at: record.generated_at }, { onConflict: "key" });
      if (writeError) {
        console.error("[ai:breakdown:write]", writeError?.message || writeError);
      } else {
        stored = true;
      }
    } catch (writeError) {
      console.error("[ai:breakdown:write]", writeError instanceof Error ? writeError.message : String(writeError));
    }

    return c.json(ok({ ...record, cached: false, stored }, rid));
  } catch (generationError) {
    const reason = generationError instanceof Error ? generationError.message : "unknown";
    const reportedStatus = Number((generationError as any)?.status);
    const status = reportedStatus === 429 || reportedStatus === 503 ? reportedStatus
      : reason === "no_provider_configured" || reason === "requested_provider_not_configured" ? 503 : 502;
    const code = String((generationError as any)?.code || (status === 503 ? "AI_NOT_CONFIGURED" : "AI_UPSTREAM"));
    const message = generationError instanceof Error
      ? generationError.message
      : status === 503 ? "Не настроен доступный AI-провайдер" : "AI-провайдеры временно недоступны";
    return error(c, rid, status, code, message);
  }
});

export default ai;
