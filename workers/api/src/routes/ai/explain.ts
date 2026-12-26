/**
 * «Объяснить с ИИ» по вопросу — один текст на всех (У-772).
 *
 * Клиент собирает промпт сам (`buildExplainPrompt`): в нём вопрос, мой ответ и
 * эталон — детерминированный набор, одинаковый для всех студентов, кто ошибся в
 * этом же вопросе. Значит объяснение можно хранить: второй студент получает
 * готовый текст, а не ещё одну генерацию.
 *
 *   POST /ai/explain  { question_id, prompt, subject_name? }
 *     → { text, cached, key }
 *
 * Правила:
 *  - только авторизованный студент (requireAuth);
 *  - кэшируются только промпты вопросов банка (`isExplainScope`: uuid вопроса +
 *    промпт 40…16 000 знаков) — личные вопросы тьютору сюда не попадают;
 *  - ключ включает отпечаток промпта, поэтому разные режимы объяснения
 *    (разбор ошибки / уточнение) — разные записи, а не подмена одним текстом;
 *  - в кэш пишется только успешный непустой ответ; ошибка модели не кэшируется.
 */
import { Hono } from "hono";

import type { Env } from "../../env";
import { ok, fail, requestId } from "../../lib/response";
import { requireAuth, type AuthVariables } from "../../middleware/auth";
import { createServiceClient } from "../../lib/supabase";
import { withSafetyNote } from "../../lib/medical-safety";
import { rateLimit } from "../../lib/redis";
import { aiDailyQuota, aiQuotaMessage, logAiCall, logAiQuotaRejection } from "../../lib/ai-usage";
import { trackedGeneration } from "./helpers";
import { requestExecutionContext } from "./helpers/exec-context.ts";
import { resolveActionDecision } from "../../lib/agent-passport";
import {
  explainCacheKey,
  explainSystemPrompt,
  isExplainScope,
  isFreshExplain,
  normalizePrompt,
} from "../../lib/explain-cache";
import {
  AI_QUESTION_LIMIT_CODE,
  afterQuestionAiUse,
  countQuestionAiUses,
  questionAiLimitMessage,
  questionAiUsage,
  questionAiUsageFields,
} from "../../lib/ai-question-limit";

const ai = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

/**
 * Ревизия wave55 (REVIEW53): F9 после pack-370 отдавал студенту дословный e.message
 * и любой e.code (no_provider_configured, TIMEOUT/EMPTY_RESPONSE, «GigaChat временно
 * недоступен», «Workers AI timed out»). Наружу — только публичные AI_*-коды и
 * нейтральный русский текст; внутренние подробности остаются в console.error.
 */
const PUBLIC_ERROR_CODES = new Set([
  "AI_NOT_CONFIGURED",
  "AI_BILLING",
  "AI_PROVIDER_UNAVAILABLE",
  "AI_DATA_UNAVAILABLE",
  "AI_RATE_LIMIT",
  "AI_UPSTREAM_UNAVAILABLE",
  "AI_UPSTREAM",
  "AI_EMPTY_RESPONSE",
]);
const STUDENT_ERROR_MESSAGES: Record<string, string> = {
  AI_NOT_CONFIGURED: "Не настроен доступный AI-провайдер",
  AI_BILLING: "ИИ-помощник временно недоступен — попробуйте позже",
  AI_PROVIDER_UNAVAILABLE: "Выбранный ИИ-провайдер временно недоступен",
  AI_DATA_UNAVAILABLE: "ИИ-сервис временно недоступен",
  AI_RATE_LIMIT: "Слишком много запросов к ИИ — попробуйте чуть позже",
};

/** site_content закрыт для студенческой роли — читаем и пишем сервисным ключом. */
function store(c: any) {
  return createServiceClient(c.env) || c.get("supabase");
}

function error(c: any, rid: string, status: number, code: string, message: string) {
  const { body, status: responseStatus } = fail(code, message, status, rid);
  return c.json(body, responseStatus as any);
}

ai.post("/explain", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");

  let payload: { question_id?: string; prompt?: string; subject_name?: string } = {};
  try {
    payload = await c.req.json();
  } catch {
    return error(c, rid, 400, "VALIDATION", "Некорректный JSON");
  }
  if (!isExplainScope(payload.question_id, payload.prompt)) {
    return error(c, rid, 422, "VALIDATION", "Нужен question_id вопроса банка и промпт 40…16000 знаков");
  }

  // Паспорт «Наставник» (Том IV): если он есть — он решает, можно ли объяснять, и
  // считает дневной предел. Паспорта нет — объяснение работает как раньше, иначе
  // новая функция отключила бы старую у всех.
  const passport = await resolveActionDecision(store(c), user.id, {
    role: "mentor",
    actions: ["explain"],
    data: ["own_answers", "topic_materials"],
    roleLabel: "Наставник",
    actionPhrase: "объяснять",
    dataPhrase: "вашим ответам и материалам темы",
  });
  if (!passport.allowed && passport.reason !== "no_passport") {
    const status = passport.reason === "limit" ? 429 : 403;
    return error(c, rid, status, "PASSPORT_DENIED", passport.message);
  }
  // Прогон пишем в аудит (по нему считается предел) — только когда паспорт есть.
  const noteRun = () => {
    if (!passport.allowed) return;
    const runDb = store(c);
    const run = (async () => {
      await runDb.from("agent_runs").insert({ user_id: user.id, passport_id: passport.passportId, kind: "explain", question_id: questionId });
    })();
    try { c.executionCtx.waitUntil(run); } catch { void run; }
  };
  const questionId = String(payload.question_id);
  const prompt = normalizePrompt(String(payload.prompt));
  const key = explainCacheKey(questionId, prompt);
  const db = store(c);

  // У-797: «Спросить ИИ» по одному вопросу — не больше трёх раз. Проверка стоит
  // до кэша: попадание в общий кэш тоже обращение, иначе лимит обходится
  // повторным кликом по разогретому вопросу.
  const usage = questionAiUsage(await countQuestionAiUses(db, user.id, questionId));
  if (usage.exceeded) {
    await logAiQuotaRejection(c.env, {
      route: "POST /ai/explain",
      feature: "explain",
      userId: user.id,
      requestId: rid,
      metadata: { question_id: questionId, question_limit: usage.limit, question_used: usage.used },
    });
    const refusal = fail(
      AI_QUESTION_LIMIT_CODE,
      questionAiLimitMessage(usage),
      429,
      rid,
      questionAiUsageFields(usage),
    );
    return c.json(refusal.body, refusal.status as any);
  }
  const used = afterQuestionAiUse(usage);

  // 1. Готовое объяснение: читаем и отдаём, модель не зовём.
  //    Колонка — `payload` (key/payload/updated_at), как у разбора в breakdown.ts.
  const readStarted = Date.now();
  try {
    const cachedRow = await db
      .from("site_content")
      .select("payload,updated_at")
      .eq("key", key)
      .maybeSingle();
    if (cachedRow.error) console.error("[ai:explain:read]", cachedRow.error.message || cachedRow.error);
    const record = cachedRow.data
      ? { ...(cachedRow.data as any).payload, updated_at: (cachedRow.data as any).updated_at }
      : null;
    if (isFreshExplain(record)) {
      // Попадание пишем в журнал как отдельного «провайдера»: генерации не
      // было, но экономия должна быть видна в /admin, иначе кэш не отличить
      // от «модель не понадобилась». provider='cache' — это и есть экономия.
      await logAiCall(c.env, {
        route: "POST /ai/explain",
        feature: "explain",
        provider: "cache",
        model: "explain-cache",
        latencyMs: Math.max(0, Date.now() - readStarted),
        outcome: "ok",
        userId: user.id,
        requestId: rid,
        metadata: { cache_hit: true, question_id: questionId },
      });
      // Приписка безопасности добавляется при выдаче, а не в кэш: текст один
      // для всех, кто ошибся в этом вопросе, а приписка зависит от содержимого.
      const hit = withSafetyNote(String(record?.text || ""));
      noteRun();
      return c.json(ok({
        text: hit.text,
        cached: true,
        key,
        ...questionAiUsageFields(used),
        ...(hit.result.flagged ? { safety: "flagged" as const, safety_issues: hit.result.issues } : {}),
      }, rid));
    }
  } catch (readError) {
    console.error("[ai:explain:read]", readError instanceof Error ? readError.message : String(readError));
  }

  // 2. Нет в кэше: считаем квоту и генерируем.
  const rl = await rateLimit(c.env, `ai:explain:${user.id}`, 30, 300);
  if (!rl.allowed) return error(c, rid, 429, "RATE_LIMIT", "Слишком много объяснений подряд. Подождите пару минут.");
  const quota = await aiDailyQuota(c.env, "explain", user.id);
  if (!quota.allowed) {
    await logAiQuotaRejection(c.env, { route: "POST /ai/explain", feature: "explain", userId: user.id, requestId: rid });
    return error(c, rid, 429, "AI_DAILY_LIMIT", aiQuotaMessage(quota, "explain"));
  }

  // F11: предмет из тела запроса — текст клиента, поэтому он идёт только в
  // user-часть, а system-часть строится без него (explainSystemPrompt(null)).
  const subjectName = payload.subject_name ? String(payload.subject_name).trim().slice(0, 120) : null;
  const userContent = subjectName ? `Предмет: ${subjectName}\n${prompt}` : prompt;
  let text = "";
  try {
    const result = await trackedGeneration(
      c.env,
      [
        { role: "system", content: explainSystemPrompt(null) },
        { role: "user", content: userContent },
      ],
      "auto",
      0.25,
      { route: "POST /ai/explain", feature: "explain", userId: user.id, subjectSlug: null, requestId: rid, metadata: { question_id: questionId } },
      undefined,
      undefined,
      undefined,
      undefined,
      requestExecutionContext(c),
    );
    text = String(result.text || "").trim();
  } catch (e) {
    const reason = e instanceof Error ? e.message : "unknown";
    const reportedStatus = Number((e as any)?.status);
    const status = reportedStatus === 429 || reportedStatus === 503 ? reportedStatus
      : reason === "no_provider_configured" || reason === "requested_provider_not_configured" ? 503 : 502;
    // Наружу — только публичный код и нейтральный текст (см. PUBLIC_ERROR_CODES).
    const rawCode = String((e as any)?.code || "");
    const code = PUBLIC_ERROR_CODES.has(rawCode) ? rawCode : status === 503 ? "AI_NOT_CONFIGURED" : "AI_UPSTREAM";
    const message = STUDENT_ERROR_MESSAGES[code]
      || (status === 429 ? STUDENT_ERROR_MESSAGES.AI_RATE_LIMIT
        : status === 503 ? "AI-объяснения временно недоступны" : "AI-провайдеры временно недоступны");
    console.error("[ai:explain:generate]", rid, status, code, reason);
    return error(c, rid, status, code, message);
  }
  if (!text) return error(c, rid, 502, "AI_UPSTREAM", "Модель вернула пустой ответ");

  // 3. Кладём в кэш. Ошибка записи не ломает ответ студенту.
  let stored = false;
  try {
    const row = await db
      .from("site_content")
      .upsert(
        {
          key,
          payload: { text, question_id: questionId, kind: "explain", generated_at: new Date().toISOString() },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" },
      );
    if (row.error) console.error("[ai:explain:write]", row.error.message || row.error);
    stored = !row.error;
  } catch (writeError) {
    console.error("[ai:explain:write]", writeError instanceof Error ? writeError.message : String(writeError));
    stored = false;
  }

  const served = withSafetyNote(text);
  noteRun();
  return c.json(ok({
    text: served.text,
    cached: false,
    key,
    stored,
    ...questionAiUsageFields(used),
    ...(served.result.flagged ? { safety: "flagged" as const, safety_issues: served.result.issues } : {}),
  }, rid));
});

export default ai;
