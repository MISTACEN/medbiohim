/** Совместимый /chat и оценка устного ответа. */
import { Hono } from "hono";

import type { Env } from "../../env";
import { ok, fail, requestId } from "../../lib/response";
import { requireAuth, type AuthVariables } from "../../middleware/auth";

import { rateLimit } from "../../lib/redis";
import { shouldUseLectureRag } from "../../lib/ai-scope";

import { loadUserAiOverride } from "../../lib/user-ai-config";
import { aiDailyQuota, aiQuotaMessage, logAiQuotaRejection } from "../../lib/ai-usage";
import { formatAnswer } from "../../lib/ai-citations";

// Shared JavaScript AI provider implementation bundled by Wrangler.
// @ts-expect-error The integration module is plain JavaScript without type declarations.
import { generateAiCompletion } from "../../lib/legacy-ports/ai-chat.js";
// Корпус «Подготовка к ЦНС» для RAG тьютора (только physiology, вне лекций).

const ai = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
import { MODE_TEMPERATURE, normalizeChatMode, parseOralVerdict, parseAnswerCheck, trackedGeneration, systemPrompt, buildLectureContext, selectAnswerImages } from "./helpers";
import { requestExecutionContext } from "./helpers/exec-context.ts";
import { attachCitation } from "../../lib/answer-citation";
import { withSafetyNote } from "../../lib/medical-safety";
import { loadCheckDecision } from "../../lib/agent-passport";
import { createServiceClient } from "../../lib/supabase";
import type { ChatMessage, LectureCitation } from "./helpers";
import { buildStudyContext } from "./study-context";

ai.post("/chat", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const rl = await rateLimit(c.env, `ai:chat:${user.id}`, 30, 300);
  if (!rl.allowed) {
    const { body, status } = fail("RATE_LIMIT", "Лимит AI-запросов исчерпан", 429, rid);
    return c.json(body, status as 429);
  }
  // Суточная квота: минута уже ограничена выше, здесь — расход за день.
  const quota = await aiDailyQuota(c.env, "tutor_chat", user.id);
  if (!quota.allowed) {
    await logAiQuotaRejection(c.env, {
      route: "POST /ai/chat",
      feature: "tutor_chat",
      userId: user.id,
      requestId: rid,
    });
    const { body, status } = fail("AI_DAILY_LIMIT", aiQuotaMessage(quota, "tutor_chat"), 429, rid);
    return c.json(body, status as 429);
  }
  let payload: { messages?: { role?: string; content?: string }[]; model?: string; provider?: string; context_scope?: string; mode?: string; subject_slug?: string } = {};
  try { payload = await c.req.json(); } catch {
    const { body, status } = fail("VALIDATION", "Некорректный JSON", 400, rid);
    return c.json(body, status as 400);
  }
  if (!Array.isArray(payload.messages) || payload.messages.length === 0) {
    const { body, status } = fail("VALIDATION", "Нужен messages[]", 400, rid);
    return c.json(body, status as 400);
  }
  const mode = normalizeChatMode(payload.mode);
  const temperature = MODE_TEMPERATURE[mode];
  const subjectSlug = payload.subject_slug ? String(payload.subject_slug).slice(0, 80) : null;
  const chatMessages: ChatMessage[] = payload.messages.slice(-40).map((message): ChatMessage => ({
    role: message.role === "assistant" || message.role === "system" ? message.role : "user",
    content: String(message.content || "").slice(0, 12000),
  })).filter((message) => message.content.trim().length > 0);
  // Пустые/пробельные сообщения клиента до модели не доходят: иначе провайдер
  // отвечал 422 VALIDATION_ERROR, а клиент получал 502 вместо честного 400.
  // Требуем хотя бы одно сообщение пользователя: system+assistant без user
  // не образует вопрос, а RAG остался бы с пустым lastQuestion.
  if (!chatMessages.some((message) => message.role === "user")) {
    const { body, status } = fail("VALIDATION", "Нужны непустые сообщения", 400, rid);
    return c.json(body, status as 400);
  }
  // Ровно один system-блок: провайдер получает только первый system-message,
  // поэтому учебный срез и материалы курса склеиваются в один текст.
  const systemSections: string[] = [systemPrompt(subjectSlug)];
  // Режим «study»: ассистент /study получает срез учебного состояния студента
  // как system-контекст. Срез собирается на каждый запрос и в историю не пишется.
  if (payload.context_scope === "study") {
    try {
      const snapshot = await buildStudyContext(c.get("supabase"), user.id);
      if (snapshot) {
        systemSections.push(
          "Ты — учебный ассистент студента. Ниже — актуальный срез его учебного состояния"
            + " (расписание, темы из планов предметов, ДЗ, слабые темы, очереди повторения). Используй его"
            + " для конкретных советов: что делать сегодня, к чему готовиться и в каком порядке."
            + " Посещение пары само собой — в планах нужны подготовительные действия: тема лекции"
            + " из плана предмета, ДЗ с описанием, повторение перед коллоквиумом или контрольной."
            + " Не выдумывай события, которых нет в данных.\n\n=== УЧЕБНЫЙ КОНТЕКСТ ===\n" + snapshot,
        );
      }
    } catch (contextError) {
      console.error("[ai:study-context]", contextError instanceof Error ? contextError.message : String(contextError));
    }
  }
  // RAG только для предметного вопроса в точном режиме: без subject_slug
  // материалы не подмешиваются, а служебный срез /study идёт без них всегда.
  let citations: LectureCitation[] = [];
  const lastQuestion = [...chatMessages].reverse().find((message) => message.role === "user")?.content || "";
  if (shouldUseLectureRag({ mode, subjectSlug, contextScope: payload.context_scope })) {
    const rag = await buildLectureContext(c.get("supabase"), subjectSlug, lastQuestion);
    if (rag.block) systemSections.push(rag.block);
    citations = rag.citations;
  }
  // Фото к ответу: реальные микропрепараты и электронограммы курса. Модель их
  // не рисует — она получает список названий и ссылается на настоящие снимки.
  // Подбор строгий: без совпадения названия препарата картинок нет.
  const answerImages = payload.context_scope === "study"
    ? []
    : await selectAnswerImages(c.get("supabase"), subjectSlug, lastQuestion);
  if (answerImages.length) {
    systemSections.push(
      "К ответу будут приложены изображения курса: "
        + answerImages.map((image, index) => `(${index + 1}) «${image.title}»`).join(", ")
        + ". Если они относятся к вопросу, сошлись на них по названию и объясни, что смотреть;"
        + " не описывай того, чего на снимке нет.",
    );
  }
  const messages: ChatMessage[] = [
    { role: "system", content: systemSections.join("\n\n") },
    ...chatMessages.filter((message) => message.role !== "system"),
  ];
  try {
    const userOverride = await loadUserAiOverride(c.env, c.get("supabase"), user.id);
    const chatRequested = payload.provider === "custom" || (!payload.provider && (userOverride as any)?.preferOwn)
      ? "custom"
      : payload.provider;
    const result = await trackedGeneration(c.env, messages, chatRequested, temperature, {
      route: "POST /ai/chat",
      feature: "tutor_chat",
      userId: user.id,
      subjectSlug,
      requestId: rid,
      metadata: { mode, context_scope: payload.context_scope ?? null },
    }, userOverride ?? undefined, undefined, undefined, undefined, requestExecutionContext(c));
    // Явно запрошенный провайдер мог отказать: клиент должен видеть, что ответ
    // пришёл от другого, а не считать, что Mistral/GigaChat работает.
    const requested = String(payload.provider || "").trim().toLowerCase();
    const fellBackFrom = requested && requested !== "auto" && result.provider !== requested ? requested : null;
    // Безопасность: если модель дала личное назначение (дозировка «принимайте»,
    // диагноз «у вас…»), ответ остаётся, но получает явную приписку, а флаг
    // уходит клиенту — учебный разбор не должен читаться как рецепт.
    const safety = withSafetyNote(formatAnswer(result.text, citations));
    return c.json(ok({
      message: { role: "assistant", content: safety.text },
      ...(safety.result.flagged ? { safety: "flagged" as const, safety_issues: safety.result.issues } : {}),
      provider: result.provider,
      model: result.model,
      ...(fellBackFrom ? { fallback_from: fellBackFrom } : {}),
      mode,
      sources: citations,
      ...(answerImages.length ? { images: answerImages } : {}),
    }, rid));
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown";
    const reportedStatus = Number((error as any)?.status);
    const status = reportedStatus === 429 || reportedStatus === 503 ? reportedStatus
      : reason === "no_provider_configured" || reason === "requested_provider_not_configured" ? 503 : 502;
    const { body, status: responseStatus } = fail(String((error as any)?.code || (status === 503 ? "AI_NOT_CONFIGURED" : "AI_UPSTREAM")), error instanceof Error ? error.message : status === 503 ? "Не настроен доступный AI-провайдер" : "AI-провайдеры временно недоступны", status, rid);
    return c.json(body, responseStatus as 502 | 503);
  }
});

/**
 * Оценка устного ответа студента (roadmap 2.8): текст ответа (расшифровка речи
 * или набранный вручную) сравнивается с эталоном банка по критериям полноты,
 * точности и владения терминами. Ответ — строго JSON, чтобы фронт не парсил прозу.
 */
ai.post("/oral-evaluate", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const rl = await rateLimit(c.env, `ai:oral:${user.id}`, 20, 300);
  if (!rl.allowed) {
    const { body, status } = fail("RATE_LIMIT", "Слишком много оценок подряд. Подождите пару минут.", 429, rid);
    return c.json(body, status as 429);
  }
  // Суточная квота (минута ограничена выше): проверка до вызова модели.
  const quota = await aiDailyQuota(c.env, "oral_exam", user.id);
  if (!quota.allowed) {
    await logAiQuotaRejection(c.env, { route: "POST /ai/oral-evaluate", feature: "oral_exam", userId: user.id, requestId: rid });
    const { body, status } = fail("AI_DAILY_LIMIT", aiQuotaMessage(quota, "oral_exam"), 429, rid);
    return c.json(body, status as 429);
  }
  let payload: { question?: string; reference?: string; answer?: string } = {};
  try { payload = await c.req.json(); } catch {
    const { body, status } = fail("VALIDATION", "Некорректный JSON", 400, rid);
    return c.json(body, status as 400);
  }
  const question = String(payload.question || "").slice(0, 800).trim();
  const reference = String(payload.reference || "").slice(0, 6000).trim();
  const answer = String(payload.answer || "").slice(0, 6000).trim();
  if (!question || !answer) {
    const { body, status } = fail("VALIDATION", "Нужны question и answer", 400, rid);
    return c.json(body, status as 400);
  }
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: [
        "Ты — строгий, но доброжелательный экзаменатор медицинского вуза.",
        "Студент ответил вслух (текст — расшифровка речи, возможны оговорки распознавания).",
        "Сравни ответ с эталоном и оцени: полнота, точность фактов, владение терминами.",
        "Не требуй дословного совпадения с эталоном: оценивай смысл, не форму.",
        "Оговорки распознавания речи (пропуски знаков, похожие слова) не снижают балл, если смысл ясен.",
        "Ответь СТРОГО в формате JSON без markdown-обёртки:",
        '{"score":0,"verdict":"…","missed":["пункт 1","пункт 2"],"mistakes":["…"],"follow_up":"уточняющий вопрос"}',
        'score — целое 0-10; verdict — одной фразой «Принято»/«Почти»/«Не принято» с кратким обоснованием;',
        'missed — важное из эталона, чего нет в ответе (пустой массив если всё названо);',
        'mistakes — фактические ошибки ответа; follow_up — уточняющий вопрос экзаменатора.',
        reference ? "" : "(Эталона нет: оценивай ответ сам по медицинским знаниям.)",
      ].filter(Boolean).join("\n"),
    },
    // Эталон идёт в user-часть, а не в system: инструкции экзаменатора —
    // отдельно от проверяемого материала (как в oral-check / open-answer-ai).
    {
      role: "user",
      content: [
        "Вопрос билета: " + question,
        reference ? "=== ЭТАЛОН ===\n" + reference : "",
        "Ответ студента: " + answer,
      ].filter(Boolean).join("\n\n"),
    },
  ];
  try {
    const result = await trackedGeneration(c.env, messages, "auto", 0.2, {
      route: "POST /ai/oral-evaluate",
      feature: "oral_exam",
      userId: user.id,
      requestId: rid,
    }, undefined, undefined, undefined, undefined, requestExecutionContext(c));
    const parsed = parseOralVerdict(result.text);
    if (!parsed) {
      const { body, status } = fail("AI_MALFORMED", "Экзаменатор вернул ответ не в том формате — попробуйте ещё раз", 502, rid);
      return c.json(body, status as 502);
    }
    return c.json(ok({ ...parsed, provider: result.provider, model: result.model }, rid));
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown";
    const reportedStatus = Number((error as any)?.status);
    const status = reportedStatus === 429 || reportedStatus === 503 ? reportedStatus
      : reason === "no_provider_configured" || reason === "requested_provider_not_configured" ? 503 : 502;
    const { body, status: responseStatus } = fail(String((error as any)?.code || (status === 503 ? "AI_NOT_CONFIGURED" : "AI_UPSTREAM")), error instanceof Error ? error.message : "ИИ-провайдеры временно недоступны", status, rid);
    return c.json(body, responseStatus as 502 | 503);
  }
});

/**
 * Пояснение кафедры к вопросу — эталон для цитаты проверяющего.
 *
 * Берётся только опубликованный и не архивный вопрос и только непустое
 * пояснение; любой сбой (нет строки, архивный вопрос, короткий текст, ошибка
 * базы) честно означает «эталона нет»: проверяющий ответит без ссылки, а не
 * со ссылкой на эталон архивного вопроса.
 */
async function loadQuestionExplanation(db: any, questionId: string): Promise<string> {
  if (!db) return "";
  try {
    const { data, error } = await db
      .from("questions")
      // SEC-002: explanation — sensitive-колонка. Фильтр публикации/архива
      // остаётся в самом запросе service-клиента, а не только в памяти.
      .select("explanation,is_published,archived_at")
      .eq("id", questionId)
      .eq("is_published", true)
      .is("archived_at", null)
      .maybeSingle();
    if (error) {
      console.error("[ai:check:explanation]", error.message || error);
      return "";
    }
    const row = data as any;
    const text = String(row?.explanation || "").trim();
    // Архивный вопрос — не эталон: его пояснение устарело и цитатой быть не может.
    if (row?.is_published === false || row?.archived_at || text.length < 24) return "";
    return text.slice(0, 4000);
  } catch (error) {
    console.error("[ai:check:explanation]", error instanceof Error ? error.message : String(error));
    return "";
  }
}

/**
 * Второе мнение по тестовому вопросу (арбитр). Маленькая модель получает
 * только вопрос, ключ и выбор студента и отвечает строгим JSON. Смысл — не
 * переписать разбор, а дать независимый вердикт: если он расходится с
 * разбором, студент видит предупреждение, а не уверенное «ваш ответ вернее».
 *
 * Учёт — в общей фиче tutor_chat: отдельной строки в журнале ИИ нет, зато
 * суточная квота и статистика остаются в одной колонке без миграции.
 */
ai.post("/check-answer", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const rl = await rateLimit(c.env, `ai:check:${user.id}`, 40, 300);
  if (!rl.allowed) {
    const { body, status } = fail("RATE_LIMIT", "Слишком много проверок подряд. Подождите пару минут.", 429, rid);
    return c.json(body, status as 429);
  }
  // Суточная квота тьютора (минута ограничена выше): проверка до вызова модели.
  const quota = await aiDailyQuota(c.env, "tutor_chat", user.id);
  if (!quota.allowed) {
    await logAiQuotaRejection(c.env, { route: "POST /ai/check-answer", feature: "tutor_chat", userId: user.id, requestId: rid });
    const { body, status } = fail("AI_DAILY_LIMIT", aiQuotaMessage(quota, "tutor_chat"), 429, rid);
    return c.json(body, status as 429);
  }
  // Паспорт «проверяющий» решает, можно ли проверять: без действия `check` или
  // доступа к своим ответам — отказ, при исчерпанном дне — 429. Нет паспорта —
  // работаем как раньше, иначе новая функция отключила бы старую у всех.
  const passport = await loadCheckDecision(createServiceClient(c.env), user.id);
  if (!passport.allowed && passport.reason !== "no_passport") {
    const status = passport.reason === "limit" ? 429 : 403;
    const { body, status: responseStatus } = fail("PASSPORT_DENIED", passport.message, status, rid);
    return c.json(body, responseStatus as 403 | 429);
  }

  let payload: { question?: string; key?: string; chosen?: string; options?: unknown; question_id?: unknown } = {};
  try { payload = await c.req.json(); } catch {
    const { body, status } = fail("VALIDATION", "Некорректный JSON", 400, rid);
    return c.json(body, status as 400);
  }
  const question = String(payload.question || "").slice(0, 2000).trim();
  const key = String(payload.key || "").slice(0, 500).trim();
  const chosen = String(payload.chosen || "").slice(0, 500).trim();
  if (!question || !key || !chosen) {
    const { body, status } = fail("VALIDATION", "Нужны question, key и chosen", 400, rid);
    return c.json(body, status as 400);
  }
  const options = (Array.isArray(payload.options) ? payload.options : [])
    .map((option) => String(option || "").slice(0, 300)).filter(Boolean).slice(0, 8);
  // Эталон «проверяющего» — пояснение кафедры из самого вопроса. Читаем его в
  // базе по id, а не берём из тела запроса: иначе студент подставит «источник»
  // сам, и цитата будет подтверждать что угодно. Нет пояснения — нет цитаты.
  const questionId = String(payload.question_id || "").trim();
  // SEC-002: explanation читается из questions только service-клиентом (с
  // fallback на user-клиент, если key не настроен).
  const reference = questionId
    ? await loadQuestionExplanation(createServiceClient(c.env) ?? c.get("supabase"), questionId)
    : "";
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: [
        "Ты — арбитр тестового вопроса по программе медицинского вуза.",
        "Тебе дают вопрос, ответ из ключа и ответ студента. Главный источник истины —",
        "материал кафедры: если ключ согласуется с тем, как тему объясняют в курсе,",
        "вердикт key, даже когда общая литература говорит иначе или спорно.",
        "Ключ ошибочен (verdict user) только при прямом противоречии учебнику кафедры,",
        "а не из-за другого мнения из общей литературы. Уверен меньше чем на 80 % —",
        "вердикт key и why начинается со слова «вероятно».",
        "Если верного варианта нет ни в ключе, ни у студента — это вердикт both.",
        "Ответь СТРОГО в формате JSON без markdown-обёртки:",
        '{"correct":"вариант, который верен по механизму","verdict":"key|user|both","why":"одна фраза обоснования","quote":"дословный фрагмент эталона"}',
        "verdict: key — верен ключ; user — прав студент, а ключ ошибается; both — оба неверны.",
        reference
          ? "Поле quote — ДОСЛОВНАЯ цитата из эталона ниже (не пересказ, не свои слова), 1-2 предложения."
          : "Поле quote оставь пустым: эталона нет, ссылаться не на что.",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        "Вопрос: " + question,
        options.length ? "Варианты:\n" + options.map((option, index) => `${String.fromCharCode(65 + index)}) ${option}`).join("\n") : "",
        "Ответ в ключе: " + key,
        "Ответ студента: " + chosen,
        reference ? "Эталон (фрагмент курса):\n" + reference : "",
      ].filter(Boolean).join("\n\n"),
    },
  ];
  try {
    const result = await trackedGeneration(c.env, messages, "auto", 0.1, {
      route: "POST /ai/check-answer",
      feature: "tutor_chat",
      userId: user.id,
      requestId: rid,
    }, undefined, undefined, undefined, undefined, requestExecutionContext(c));
    const parsed = parseAnswerCheck(result.text);
    if (!parsed) {
      const { body, status } = fail("AI_MALFORMED", "Арбитр вернул ответ не в том формате", 502, rid);
      return c.json(body, status as 502);
    }
    // Модель охотно выдумывает красивые цитаты: принимаем только ту, что
    // дословно есть в эталоне. Не нашлась — вердикт без ссылки, а не с ложной.
    const withCitation = attachCitation(parsed, reference);
    // Аудит прогона: по нему считаются пределы паспорта (requests_per_day).
    if (passport.allowed) {
      const db = createServiceClient(c.env);
      if (db) {
        const run = (async () => {
          await db.from("agent_runs").insert({ user_id: user.id, passport_id: passport.passportId, kind: "check", question_id: questionId || null });
        })();
        try { c.executionCtx.waitUntil(run); } catch { void run; }
      }
    }
    return c.json(ok({ ...withCitation, provider: result.provider, model: result.model }, rid));
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown";
    const reportedStatus = Number((error as any)?.status);
    const status = reportedStatus === 429 || reportedStatus === 503 ? reportedStatus
      : reason === "no_provider_configured" || reason === "requested_provider_not_configured" ? 503 : 502;
    const { body, status: responseStatus } = fail(String((error as any)?.code || (status === 503 ? "AI_NOT_CONFIGURED" : "AI_UPSTREAM")), error instanceof Error ? error.message : status === 503 ? "Не настроен доступный AI-провайдер" : "AI-провайдеры временно недоступны", status, rid);
    return c.json(body, responseStatus as 502 | 503);
  }
});

export default ai;
