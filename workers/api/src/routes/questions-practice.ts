import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { confidenceLabel, nextConfidenceFrom, type ConfidenceLevel } from "../lib/confidence";
import { emitAnswerEvent } from "../lib/ai-events";
import { attachHints } from "../lib/question-hints";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";
import { normalizeQuestion, publicOptions } from "../../../../integrations/cloudflare-api/src/question-format.js";
import { decideQuestionAnswerReveal, questionInOpenAttempt } from "./question-answer-gate";
import { gradeShortAnswer } from "../lib/short-answer.ts";
import { gradeLongAnswer } from "../lib/long-answer.ts";
import { attachCases, loadCasesForQuestions } from "../lib/cases";

/**
 * Тренировка по теме: отдельный контур банка вопросов.
 *
 * Банк (`/questions`) отдаёт эталон сразу — по нему готовятся. Здесь эталона
 * в разметке нет: вердикт, верный вариант и объяснение приходят только после
 * ответа, а результат пишется в `user_question_states` — на нём держится и
 * подпись «решено M» в оглавлении тем, и будущая SRS-очередь.
 *
 * Файл отделён от questions.ts по архитектурному бюджету (400 строк).
 */
const practice = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

practice.get("/practice", requireAuth, async (c) => {
  const rid = requestId();
  const supabase = c.get("supabase");
  const readDb = createServiceClient(c.env) ?? supabase;
  const userId = c.get("user").id;
  const subjectId = String(c.req.query("subject_id") || "").trim();
  const topicId = String(c.req.query("topic_id") || "").trim();
  const rawLimit = Number(c.req.query("limit") || 10);
  const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : 10, 1), 30);
  const mode = String(c.req.query("mode") || "new");
  // Марафон («weak») идёт по провалам и теме не принадлежит: там достаточно
  // subject_id, а вопросы берутся из user_question_states.
  const weakMode = mode === "weak";
  if (!UUID.test(subjectId) || (!weakMode && !UUID.test(topicId))) {
    const { body, status } = fail("VALIDATION_ERROR", "subject_id and topic_id required", 422, rid);
    return c.json(body, status as 422);
  }
  try {
    if (weakMode) {
      // Марафон: ровно те вопросы, где ответ был неверным. Свежие провалы —
      // первыми, чтобы повтор шёл по горячим следам.
      const { data: weakStates } = await readDb
        .from("user_question_states")
        .select("question_id,last_seen_at")
        .eq("user_id", userId)
        .eq("status", "in_progress")
        .order("last_seen_at", { ascending: false })
        // Берём с запасом: часть провалов может оказаться открытыми вопросами,
        // их отбрасываем ниже, и набора всё равно должно хватить.
        .limit(limit * 3);
      const weakIds = ((weakStates || []) as any[])
        .map((row) => String(row.question_id))
        .filter((id) => UUID.test(id));
      if (!weakIds.length) {
        return c.json(ok({ items: [], mode, limit }, rid));
      }
      // Только закрытые вопросы: у открытых нет вариантов, автопроверки нет,
      // и такой «провал» не закрылся бы никогда — марафон крутился бы вечно.
      const { data: weakRows, error: weakError } = await readDb
        .from("questions")
        .select("id,text,type,options,answer,answer_pattern,solution_steps,media,topic_id,module_id,subject_id,difficulty")
        .in("id", weakIds)
        .eq("subject_id", subjectId)
        .eq("is_published", true)
        .is("archived_at", null)
        .in("type", ["mcq", "short_answer", "long_answer"]);
      if (weakError) throw weakError;
      const order = new Map(weakIds.map((id, index) => [id, index]));
      const weakItems = ((weakRows || []) as any[])
        .sort((a, b) => (order.get(String(a.id)) ?? 999) - (order.get(String(b.id)) ?? 999))
        .map((row) => {
          const normalized = normalizeQuestion(
            { type: row.type, text: row.text, answer: row.answer, options: row.options },
            { extractTextOptions: true },
          );
          return {
            id: row.id,
            stem: normalized.text,
            text: normalized.text,
            type: normalized.type,
            difficulty: row.difficulty ?? null,
            topic_id: row.topic_id,
            subject_id: row.subject_id,
            is_closed: normalized.is_closed,
            allow_multiple: normalized.allow_multiple,
            requires_order: normalized.order_indexes.length > 0,
            // short — ответ строкой (Ф9-05); choice — выбор вариантов.
            answer_type: row.type === "short_answer" ? "short" : row.type === "long_answer" ? "long" : "choice",
            // У развёрнутого ответа эталон — шаги, а не строка answer.
            has_answer: Boolean(String(row.answer || "").trim())
              || (Array.isArray(row.solution_steps) && row.solution_steps.length > 0),
            // Рисунок к вопросу (структура, электронограмма): без него
            // вопрос «что изображено» в тренировке нерешаем.
            media: Array.isArray(row.media) ? row.media : [],
            options: publicOptions(normalized, false).map((option, index) => ({ ...option, index })),
          };
        })
        // Открытый вопрос («options: []», type=open) проверить нечем — в провалы
        // он попасть не должен, иначе марафон не закрывается никогда.
        .filter((item) => item.answer_type === "short" || item.answer_type === "long" ? item.has_answer : item.is_closed && item.options.length > 0)
        .slice(0, limit);
      // Условие кейса подкладываем одним запросом на весь набор.
      const weakCases = await loadCasesForQuestions(createServiceClient(c.env), weakItems.map((item) => item.id));
      return c.json(ok({ items: await attachHints(readDb, userId, attachCases(weakItems, weakCases)), mode, limit }, rid));
    }

    // «Новые» — те, где студент ещё не отвечал верно: иначе тренировка
    // выдавала бы те же вопросы, что он уже закрыл.
    let solvedIds: string[] = [];
    if (mode !== "all") {
      const { data: states } = await readDb
        .from("user_question_states")
        .select("question_id,status")
        .eq("user_id", userId)
        .eq("status", "completed")
        .limit(1000);
      solvedIds = ((states || []) as any[]).map((row) => String(row.question_id)).filter((id) => UUID.test(id));
    }
    // any: длинная цепочка фильтров на типизированном билдере PostgREST упирается
    // в TS2589 «excessively deep instantiation».
    let query: any = readDb
      .from("questions")
      .select("id,text,type,options,answer,answer_pattern,solution_steps,media,topic_id,module_id,subject_id,difficulty")
      .eq("subject_id", subjectId)
      .eq("topic_id", topicId)
      .eq("is_published", true)
      .is("archived_at", null)
      // Только одиночный/множественный выбор: у открытых и matching нет
      // автопроверки в этом контуре.
      .in("type", ["mcq", "short_answer", "long_answer"]);
    if (solvedIds.length) query = query.not("id", "in", `(${solvedIds.join(",")})`);
    // error только читается, а data пересобирается после добора текстовых типов.
    const page = await query.order("id", { ascending: true }).limit(limit * 2);
    let data = page.data;
    const error = page.error;
    // short_answer — редкий тип и по сортировке по id часто лежит за срезом:
    // добираем его отдельным запросом, иначе тренировка «не видит» такие вопросы.
    const shortQuery: any = readDb
      .from("questions")
      .select("id,text,type,options,answer,answer_pattern,solution_steps,media,topic_id,module_id,subject_id,difficulty")
      .eq("subject_id", subjectId)
      .eq("topic_id", topicId)
      .in("type", ["short_answer", "long_answer"])
      .eq("is_published", true)
      .is("archived_at", null)
      .limit(limit);
    const { data: shortRows } = await shortQuery;
    if (shortRows?.length) {
      // Короткие ответы — в начале набора: иначе их срезал финальный slice(limit),
      // и тип годами лежал бы в базе, не попадая ни в одну тренировку.
      const seen = new Set((shortRows as any[]).map((row) => String(row.id)));
      data = [...(shortRows as any[]), ...((data || []) as any[]).filter((row) => !seen.has(String(row.id)))] as any;
    }
    if (error) throw error;
    const items = ((data || []) as any[]).map((row) => {
      const normalized = normalizeQuestion(
        { type: row.type, text: row.text, answer: row.answer, options: row.options },
        { extractTextOptions: true },
      );
      return {
        id: row.id,
        stem: normalized.text,
        text: normalized.text,
        type: normalized.type,
        difficulty: row.difficulty ?? null,
        topic_id: row.topic_id,
        subject_id: row.subject_id,
        is_closed: normalized.is_closed,
        allow_multiple: normalized.allow_multiple,
        requires_order: normalized.order_indexes.length > 0,
        answer_type: row.type === "short_answer" ? "short" : row.type === "long_answer" ? "long" : "choice",
        // У развёрнутого ответа эталон — шаги, а не строка answer.
            has_answer: Boolean(String(row.answer || "").trim())
              || (Array.isArray(row.solution_steps) && row.solution_steps.length > 0),
        media: Array.isArray(row.media) ? row.media : [],
        options: publicOptions(normalized, false).map((option, index) => ({ ...option, index })),
      };
    })
      // Открытые вопросы в тренировку не идут: ответить нечем, вердикта не будет.
      // Короткий ответ идёт, если у него есть эталон.
      .filter((item) => item.answer_type === "short" || item.answer_type === "long" ? item.has_answer : item.is_closed && item.options.length > 0)
      .slice(0, limit);
    const cases = await loadCasesForQuestions(createServiceClient(c.env), items.map((item) => item.id));
    return c.json(ok({ items: await attachHints(readDb, userId, attachCases(items, cases)), mode, limit }, rid));
  } catch (error) {
    console.error("[questions:practice]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Тренировка недоступна", 503, rid);
    return c.json(body, status as 503);
  }
});

/**
 * «Задача до объяснения» (Brilliant): вопросы-крючки темы, без эталона.
 * Отдельный маршрут, а не флаг в обычной выдаче: тренировка не должна
 * подмешивать их в серию, у них другая цель — зацепить до чтения материала.
 */
practice.get("/hooks", requireAuth, async (c) => {
  const rid = requestId();
  const supabase = c.get("supabase");
  const readDb = createServiceClient(c.env) ?? supabase;
  const topicId = String(c.req.query("topic_id") || "").trim();
  if (!UUID.test(topicId)) {
    const { body, status } = fail("VALIDATION_ERROR", "topic_id required", 422, rid);
    return c.json(body, status as 422);
  }
  try {
    const { data, error } = await readDb
      .from("questions")
      .select("id,type,text,options,media")
      .eq("topic_id", topicId)
      .eq("is_hook", true)
      .eq("is_published", true).is("archived_at", null)
      .limit(3);
    if (error) throw error;
    const items = ((data || []) as any[]).map((row) => {
      const normalized = normalizeQuestion(
        { type: row.type, text: row.text, options: row.options },
        { extractTextOptions: true },
      );
      return {
        id: row.id,
        text: normalized.text,
        type: normalized.type,
        media: Array.isArray(row.media) ? row.media : [],
        options: publicOptions(normalized, false).map((option, index) => ({ ...option, index })),
      };
    }).filter((item) => item.options.length > 0);
    return c.json(ok({ items, topic_id: topicId }, rid));
  } catch (error) {
    console.error("[questions:hooks]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Задачи недоступны", 503, rid);
    return c.json(body, status as 503);
  }
});

practice.post("/answer", requireAuth, async (c) => {
  const rid = requestId();
  const supabase = c.get("supabase");
  const readDb = createServiceClient(c.env) ?? supabase;
  const userId = c.get("user").id;
  let payload: any = {};
  try { payload = await c.req.json(); } catch {}
  const questionId = String(payload.question_id || "").trim();
  const selected = Array.isArray(payload.selected_indexes)
    ? payload.selected_indexes.map((n: any) => Number(n)).filter((n: number) => Number.isInteger(n) && n >= 0).slice(0, 20)
    : [];
  const freeText = String(payload.text || "").trim().slice(0, 2000);
  if (!UUID.test(questionId)) {
    const { body, status } = fail("VALIDATION_ERROR", "question_id required", 422, rid);
    return c.json(body, status as 422);
  }
  try {
    const { data, error } = await readDb
      .from("questions")
      .select("id,type,text,answer,options,explanation,answer_pattern,solution_steps,subject_id,topic_id,is_published")
      .eq("id", questionId)
      .eq("is_published", true).is("archived_at", null)
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      const { body, status } = fail("NOT_FOUND", "Question not found", 404, rid);
      return c.json(body, status as 404);
    }
    const normalized = normalizeQuestion(
      { type: (data as any).type, text: (data as any).text, answer: (data as any).answer, options: (data as any).options },
      { extractTextOptions: true },
    );
    // Короткий ответ (Ф9-05) проверяется по строке, а не по ключам вариантов:
    // тип short_answer или свободный текст при наличии эталона.
    const shortQuestion = (data as any).type === "short_answer"
      || (!normalized.correct_indexes.length && freeText && String((data as any).answer || "").trim());
    const short = shortQuestion
      ? gradeShortAnswer(freeText, (data as any).answer, (data as any).answer_pattern)
      : null;
    // Развёрнутый ответ: балл по шагам эталона (1,0 / 0,5 / 0) и «чего не хватает».
    const long = (data as any).type === "long_answer"
      ? gradeLongAnswer(freeText, (data as any).solution_steps)
      : null;
    const correctSorted = [...normalized.correct_indexes].sort((a, b) => a - b);
    const selectedSorted = [...selected].sort((a, b) => a - b);
    const isCorrect = long
      ? (long.score === null ? null : long.score === 1)
      : short
      ? short.is_correct
      : correctSorted.length
        ? selectedSorted.length === correctSorted.length && selectedSorted.every((v, i) => v === correctSorted[i])
        : null;
    // Свободный ответ машина не судит: сохраняем как есть, вердикт — «сам сверь».
    const answeredText = freeText || publicOptions(normalized, true)
      .filter((option: any) => selected.includes(Number(option.index)))
      .map((option: any) => option.label || option.text || "")
      .join("; ");
    const revealAnswers = decideQuestionAnswerReveal(
      await questionInOpenAttempt(supabase, userId, questionId),
    );
    // Состояние вопроса: закрыт навсегда только при верном ответе. Неверный —
    // in_progress, чтобы вопрос вернулся в тренировку и в SRS-очередь.
    // Открытый ответ (нет верных индексов) состояние не трогает: машина его не
    // судит, и запись «in_progress» держала бы вопрос в провалах навсегда.
    const gradable = correctSorted.length > 0 || Boolean(short && short.is_correct !== null) || Boolean(long && long.score !== null);
    // Закрытый вопрос не «переоткрываем» неверной попыткой: иначе достаточно
    // один раз ткнуть наугад, чтобы «решено» откатилось назад.
    let previousStatus: string | null = null;
    /** Предыдущий уровень уверенности: по нему считается следующий (Том II). */
    let previousConfidence: string | null = null;
    if (gradable) {
      const probe = createServiceClient(c.env);
      if (probe) {
        const { data: existing } = await probe
          .from("user_question_states")
          .select("status,confidence")
          .eq("user_id", userId)
          .eq("question_id", questionId)
          .maybeSingle();
        previousStatus = existing?.status ?? null;
        previousConfidence = (existing as { confidence?: string } | null)?.confidence ?? null;
      }
    }
    // Тот же смысл, что у разбора попытки: неверный ответ опускает до
    // «узнаю», верный после ошибки поднимает до «применяю».
    const nextConfidence = nextConfidenceFrom(previousConfidence as ConfidenceLevel | null, isCorrect);
    const status = !gradable
      ? "ungraded"
      : isCorrect === true || previousStatus === "completed"
        ? "completed"
        : "in_progress";
    const writer = gradable ? createServiceClient(c.env) : null;
    if (writer) {
      const { error: stateError } = await writer
        .from("user_question_states")
        .upsert(
          {
            user_id: userId,
            question_id: questionId,
            status,
            personal_answer: answeredText || null,
            last_seen_at: new Date().toISOString(),
            confidence: nextConfidence,
            confidence_updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,question_id" },
        );
      if (stateError) console.error("[questions:answer:state]", stateError);
      // XP: 10 за верный, 2 за попытку. Повтор на тот же вопрос не платит —
      // уникальный индекс (user_id, kind, ref_id), дубль гасим по коду 23505.
      const { error: xpError } = await writer.from("xp_events").insert({
        user_id: userId,
        kind: isCorrect === true ? "correct" : "answer",
        points: isCorrect === true ? 10 : 2,
        ref_id: questionId,
      });
      if (xpError && xpError.code !== "23505") console.error("[questions:answer:xp]", xpError);
    }
    // Факт пишем событием, агрегат считает ночной воркер. `waitUntil` обязателен:
    // в Workers обещание без него умирает вместе с ответом, и событие теряется.
    if (gradable) {
      const wrote = emitAnswerEvent(createServiceClient(c.env), { isCorrect, userId, questionId, subjectId: payload.subject_id ?? null });
      try { c.executionCtx.waitUntil(wrote); } catch { void wrote; }
    }
    return c.json(ok({
      question_id: questionId,
      status,
      // Уровень уверенности (Том II): показывается в карточке вопроса сразу
      // после ответа, без отдельного запроса.
      confidence: gradable ? nextConfidence : (previousConfidence as ConfidenceLevel | null),
      confidence_label: confidenceLabel((gradable ? nextConfidence : previousConfidence) as ConfidenceLevel),
      is_correct: revealAnswers ? isCorrect : null,
      ...(revealAnswers
        ? {
            correct_indexes: correctSorted,
            correct_keys: normalized.correct_keys,
            answer_display: short
              ? String((data as any).answer || "")
              : long
                ? ((data as any).solution_steps || []).map((step: any, index: number) => `${index + 1}. ${step.text}`).join("\n")
                : normalized.answer_display || "",
            score: long ? long.score : null,
            max_score: long ? 1 : null,
            missing_steps: long ? long.missing : [],
            feedback: long ? long.feedback : short ? short.feedback : null,
            explanation: String((data as any).explanation || "") || null,
          }
        : { answer_hidden: true }),
    }, rid));
  } catch (error) {
    console.error("[questions:answer]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Не удалось проверить ответ", 503, rid);
    return c.json(body, status as 503);
  }
});


export default practice;
