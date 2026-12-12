import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";
import { normalizeQuestion, publicOptions } from "../../../../integrations/cloudflare-api/src/question-format.js";
import { decideQuestionAnswerReveal, questionInOpenAttempt } from "./question-answer-gate";
import { mayIncludeQuestionAnswer, publicQuestionRow, miniQuizCheckResult } from "../lib/question-answer-output.ts";

const questions = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

questions.get("/", requireAuth, async (c) => {
  const rid = requestId();
  const supabase = c.get("supabase");
  const subject = c.req.query("subject") || c.req.query("subject_slug");
  const explicitSubjectId = c.req.query("subject_id") || "";
  const limit = Math.min(Math.max(Number(c.req.query("limit") || 50), 1), 100);
  const offset = Math.min(Math.max(Number(c.req.query("offset") || 0), 0), 100000);
  const searchTerm = String(c.req.query("q") || "").trim().slice(0, 160);
  const kind = String(c.req.query("kind") || "").trim();
  // QA-15: вопросы читаем сервисным клиентом. Миграция 20261209120000 отзывает
  // у роли `authenticated` SELECT на answer/options/explanation, поэтому прямой
  // PostgREST эталон больше не отдаёт, а воркеру он нужен для has_answer и для
  // ролевого показа. RLS обойдён — значит фильтры is_published/archived_at
  // задаём явно, а эталон уходит в ответ только через publicQuestionRow.
  const readDb = createServiceClient(c.env) ?? supabase;
  const includeAnswer = c.req.query("include_answer") === "1" && await mayIncludeQuestionAnswer(supabase, c.get("user").id);
  try {
    let subjectId = explicitSubjectId && UUID.test(explicitSubjectId) ? explicitSubjectId : subject && UUID.test(subject) ? subject : "";
    if (explicitSubjectId && !UUID.test(explicitSubjectId)) {
      const { body, status } = fail("VALIDATION_ERROR", "Некорректный ID предмета", 422, rid);
      return c.json(body, status as 422);
    }
    if (subject && !subjectId) {
      // A slug can intentionally identify the same subject across courses or
      // semesters. A UUID still narrows to one row; a slug searches all active rows.
      const { data: subjects, error: subjectError } = await supabase.from("subjects").select("id").eq("slug", subject).eq("is_active", true).limit(100);
      if (subjectError) throw subjectError;
      const subjectIds = [...new Set((subjects || []).map((row: any) => String(row.id || "")).filter((id: string) => UUID.test(id)))];
      if (!subjectIds.length) return c.json(ok({ items: [], total: 0, limit, offset }, rid));
      subjectId = subjectIds.length === 1 ? subjectIds[0] : "";
      if (subjectIds.length > 1) {
        let q = readDb.from("questions").select("id,text,answer,options,subject_id,type,difficulty,is_published,source_item_id", { count: "exact" }).eq("is_published", true).is("archived_at", null).in("subject_id", subjectIds).order("created_at", { ascending: false }).range(offset, offset + limit - 1);
        if (searchTerm) q = q.ilike("text", `%${searchTerm}%`);
        if (kind) q = q.eq("type", kind);
        const { data, error, count } = await q;
        if (error) throw error;
        return c.json(ok({ items: (data || []).map((row: any) => publicQuestionRow(row, includeAnswer)), total: count || 0, limit, offset }, rid));
      }
    }
    let q = readDb.from("questions").select("id,text,answer,options,subject_id,module_id,topic_id,type,difficulty,is_published,source_item_id", { count: "exact" }).eq("is_published", true).is("archived_at", null).order("created_at", { ascending: false }).range(offset, offset + limit - 1);
    if (subjectId) q = q.eq("subject_id", subjectId);
    if (searchTerm) q = q.ilike("text", `%${searchTerm}%`);
    if (kind) q = q.eq("type", kind);
    const topicId = String(c.req.query("topic_id") || "").trim();
    if (topicId) q = q.eq("topic_id", topicId);
    const moduleId = String(c.req.query("module_id") || "").trim();
    if (moduleId) q = q.eq("module_id", moduleId);
    const withTopic = c.req.query("with_topic") === "1";
    if (withTopic) q = q.not("topic_id", "is", null);
    const { data, error, count } = await q;
    if (error) {
      const { body, status } = fail("DB_UNAVAILABLE", "Вопросы недоступны", 503, rid);
      return c.json(body, status as 503);
    }
    // Названия темы/раздела подтягиваем отдельными запросами: у legacy-таблиц
    // может не быть FK-связи, и вложенный embed уронил бы весь банк в 503.
    const rows = data || [];
    const topicIds = [...new Set(rows.map((row: any) => String(row.topic_id || "")).filter(Boolean))];
    const moduleIds = [...new Set(rows.map((row: any) => String(row.module_id || "")).filter(Boolean))];
    const topicTitles = new Map<string, string>();
    const moduleTitles = new Map<string, string>();
    if (topicIds.length) {
      const { data: topicRows } = await supabase.from("topics").select("id,title").in("id", topicIds).limit(500);
      for (const row of topicRows || []) topicTitles.set(String((row as any).id), String((row as any).title || ""));
    }
    if (moduleIds.length) {
      const { data: moduleRows } = await supabase.from("modules").select("id,title").in("id", moduleIds).limit(500);
      for (const row of moduleRows || []) moduleTitles.set(String((row as any).id), String((row as any).title || ""));
    }
    return c.json(ok({ items: rows.map((row: any) => ({
      ...publicQuestionRow(row, includeAnswer),
      topic: topicTitles.get(String(row.topic_id || "")) || "",
      module: moduleTitles.get(String(row.module_id || "")) || "",
    })), total: count || 0, limit, offset }, rid));
  } catch {
    const { body, status } = fail("DB_UNAVAILABLE", "Вопросы недоступны", 503, rid);
    return c.json(body, status as 503);
  }
});

// Темы предмета для фильтра банка вопросов: модули (методички) с темами и
// числом опубликованных вопросов по каждой теме.
/**
 * Считает строки по колонке страницами.
 *
 * PostgREST отдаёт не больше 1000 строк за запрос, а у физиологии 3084
 * опубликованных вопроса: счёт по первым 1000 давал темам за срезом `count: 0`,
 * и клиент выбрасывал их из фильтра вместе с частью общего числа.
 */
async function countByColumn(
  supabase: any,
  column: string,
  page: (from: number, to: number) => any,
): Promise<Map<string, number>> {
  const SIZE = 1000;
  const counts = new Map<string, number>();
  for (let from = 0; ; from += SIZE) {
    const { data, error } = await page(from, from + SIZE - 1);
    if (error) throw error;
    const rows = (data || []) as Record<string, unknown>[];
    for (const row of rows) {
      const key = String(row[column] || "");
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    }
    if (rows.length < SIZE) break;
  }
  return counts;
}

questions.get("/topics", requireAuth, async (c) => {
  const rid = requestId();
  const supabase = c.get("supabase");
  // Счётчики по опубликованным вопросам — тоже чтение questions: сервисный
  // клиент, потому что `authenticated` больше не видит строку целиком
  // (колоночные гранты миграции 20261209120000). Фильтры заданы явно.
  const readDb = createServiceClient(c.env) ?? supabase;
  const subjectId = String(c.req.query("subject_id") || "").trim();
  if (!UUID.test(subjectId)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный ID предмета", 422, rid);
    return c.json(body, status as 422);
  }
  try {
    const { data: moduleRows, error: modulesError } = await supabase
      .from("modules").select("id,title,order_index")
      .eq("subject_id", subjectId).eq("is_published", true)
      .order("order_index", { ascending: true }).limit(200);
    if (modulesError) throw modulesError;
    const moduleIds = (moduleRows || []).map((m: any) => String(m.id)).filter(Boolean);
    const { data: topicRows, error: topicsError } = moduleIds.length
      ? await supabase.from("topics").select("id,module_id,title,order_index").in("module_id", moduleIds).limit(1000)
      : { data: [] as any[], error: null as any };
    if (topicsError) throw topicsError;
    const topicsByModule = new Map<string, any[]>();
    for (const row of topicRows || []) {
      const key = String((row as any).module_id || "");
      if (!topicsByModule.has(key)) topicsByModule.set(key, []);
      topicsByModule.get(key)!.push(row);
    }
    const modules = (moduleRows || []).map((m: any) => ({ ...m, topics: topicsByModule.get(String(m.id)) || [] }));
    const topicIds = (topicRows || []).map((t: any) => String(t.id));
    // Читаем все страницы, а не только первые 1000: иначе темы за срезом
    // получают count 0 и клиент выкидывает их из фильтра (P-185).
    const counts = topicIds.length
      ? await countByColumn(readDb, "topic_id", (from, to) =>
          readDb.from("questions").select("topic_id")
            .eq("subject_id", subjectId).eq("is_published", true).is("archived_at", null)
            .order("id", { ascending: true }).range(from, to))
      : new Map<string, number>();
    // «Данных нет» и «решено 0» — разные вещи: если функция прогресса недоступна,
    // отдаём solved: null, а не ноль, чтобы подпись в интерфейсе не врала.
    let solvedByTopic: Map<string, number> | null = null;
    try {
      const { data: progressRows, error: progressError } = await readDb.rpc("questions_topic_progress", {
        p_subject: subjectId,
        p_user: c.get("user").id,
      });
      if (!progressError) {
        solvedByTopic = new Map<string, number>(
          ((progressRows || []) as any[]).map((row: any) => [String(row.topic_id), Number(row.solved) || 0]),
        );
      }
    } catch (error) {
      console.error("[questions:topics:progress]", error);
    }
    const items = (modules || []).map((m: any) => ({
      id: String(m.id), title: String(m.title || ""), order_index: m.order_index ?? null,
      topics: (m.topics || []).map((t: any) => ({
        id: String(t.id), title: String(t.title || ""), order_index: t.order_index ?? null,
        count: counts.get(String(t.id)) || 0,
        solved: solvedByTopic ? solvedByTopic.get(String(t.id)) || 0 : null,
      })).sort((a: any, b: any) => (a.order_index ?? 9999) - (b.order_index ?? 9999) || a.title.localeCompare(b.title, "ru")),
    }));
    return c.json(ok({ items }, rid));
  } catch (error) {
    console.error("[questions:topics]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Темы предмета недоступны", 503, rid);
    return c.json(body, status as 503);
  }
});

questions.get("/subjects", requireAuth, async (c) => {
  const rid = requestId();
  const supabase = c.get("supabase");
  // Список предметов считается по опубликованным вопросам: см. комментарий в
  // GET /questions — чтение идёт сервисным клиентом с явным is_published.
  const readDb = createServiceClient(c.env) ?? supabase;
  try {
    // Та же причина: при 6314 опубликованных вопросах срез в 1000 терял
    // предметы, все вопросы которых лежат дальше по порядку.
    const bySubject = await countByColumn(readDb, "subject_id", (from, to) =>
      readDb.from("questions").select("subject_id")
        .eq("is_published", true).is("archived_at", null)
        .order("id", { ascending: true }).range(from, to));
    const ids = [...bySubject.keys()];
    if (!ids.length) return c.json(ok({ items: [] }, rid));
    const { data, error } = await supabase.from("subjects").select("id,slug").in("id", ids).eq("is_active", true).not("slug", "is", null);
    if (error) throw error;
    return c.json(ok({ items: (data || []).filter((row: any) => row.slug).map((row: any) => ({ subject_id: row.id, subject_slug: row.slug })) }, rid));
  } catch (error) {
    console.error("[questions:subjects]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Список предметов недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});

questions.get("/mini-quiz", requireAuth, async (c) => {
  const rid = requestId();
  const supabase = c.get("supabase");
  // Вопросы мини-квиза — студенческие: читаем сервисным клиентом (после
  // колоночных грантов `authenticated` не видит answer/explanation), фильтры
  // is_published/archived_at заданы явно, эталон в выборку не входит вовсе.
  const readDb = createServiceClient(c.env) ?? supabase;
  const subjectId = String(c.req.query("subject_id") || "").trim();
  const idsRaw = String(c.req.query("ids") || c.req.query("question_ids") || "").trim();
  const ids = idsRaw.split(",").map((s) => s.trim()).filter((id) => UUID.test(id)).slice(0, 20);
  if (!subjectId || !UUID.test(subjectId) || !ids.length) {
    const { body, status } = fail("VALIDATION_ERROR", "subject_id and ids required", 422, rid);
    return c.json(body, status as 422);
  }
  try {
    // Блоки лекций явно перечисляют questionIds; фильтр по subject_id отбрасывал
    // валидные ссылки из канонических лекций (исторические блоки ссылаются на
    // вопросы другого subject). POST /mini-quiz/check уже резолвит по ID без
    // subject-фильтра — GET приведён к тому же контракту: отдаём только
    // существующие, опубликованные и не архивированные вопросы.
    const { data, error } = await readDb.from("questions").select("id,text,options,type,subject_id,is_published,source_item_id").in("id", ids).eq("is_published", true).is("archived_at", null).limit(20);
    if (error) {
      const { body, status } = fail("DB_UNAVAILABLE", "Mini-quiz unavailable", 503, rid);
      return c.json(body, status as 503);
    }
    const items = (data || []).map((row: any) => {
      const normalized = normalizeQuestion({
        type: row.type,
        text: row.text,
        answer: row.answer,
        options: row.options,
      }, { extractTextOptions: true });
      return {
        id: row.id,
        stem: normalized.text,
        text: normalized.text,
        type: normalized.type,
        subject_id: row.subject_id,
        is_closed: normalized.is_closed,
        allow_multiple: normalized.allow_multiple,
        requires_order: normalized.order_indexes.length > 0,
        options: publicOptions(normalized, false).map((option, index) => ({ ...option, index })),
      };
    });
    return c.json(ok({ items }, rid));
  } catch {
    const { body, status } = fail("DB_UNAVAILABLE", "Mini-quiz unavailable", 503, rid);
    return c.json(body, status as 503);
  }
});

questions.post("/mini-quiz/check", requireAuth, async (c) => {
  const rid = requestId();
  const supabase = c.get("supabase");
  // Проверка ответа обязана видеть эталон — значит сервисный клиент. Наружу
  // ключи уходят только через miniQuizCheckResult: до сдачи попытки он отдаёт
  // is_correct: null + answer_hidden.
  const readDb = createServiceClient(c.env) ?? supabase;
  let body: any = {};
  try { body = await c.req.json(); } catch {}
  const questionId = String(body.question_id || "").trim();
  const selected = Array.isArray(body.selected_indexes)
    ? body.selected_indexes.map((n: any) => Number(n)).filter((n: number) => Number.isInteger(n) && n >= 0)
    : [];
  if (!UUID.test(questionId)) {
    const { body: b, status } = fail("VALIDATION_ERROR", "question_id required", 422, rid);
    return c.json(b, status as 422);
  }
  try {
    const { data, error } = await readDb.from("questions").select("id,type,text,answer,options,is_published").eq("id", questionId).eq("is_published", true).maybeSingle();
    if (error || !data) {
      const { body: b, status } = fail("NOT_FOUND", "Question not found", 404, rid);
      return c.json(b, status as 404);
    }
    const normalized = normalizeQuestion({
      type: (data as any).type,
      text: (data as any).text,
      answer: (data as any).answer,
      options: (data as any).options,
    }, { extractTextOptions: true });
    const correctSorted = [...normalized.correct_indexes].sort((a, b) => a - b);
    const selectedSorted = [...selected].sort((a, b) => a - b);
    const isCorrect = correctSorted.length
      ? selectedSorted.length === correctSorted.length && selectedSorted.every((v, i) => v === correctSorted[i])
      : null;
    const revealAnswers = decideQuestionAnswerReveal(
      await questionInOpenAttempt(c.get("supabase"), c.get("user").id, questionId),
    );
    return c.json(ok(miniQuizCheckResult(isCorrect, correctSorted, normalized, revealAnswers), rid));
  } catch {
    const { body: b, status } = fail("DB_UNAVAILABLE", "Check failed", 503, rid);
    return c.json(b, status as 503);
  }
});

// ── Тренировка по теме ───────────────────────────────────────────────────
// Отдельный контур от банка: банк отдаёт эталон сразу (include_answer=1),
// тренировка — нет. Вопрос приходит с вариантами без отметки верного, а
// вердикт и разбор появляются только после ответа (POST /questions/answer).
questions.get("/practice", requireAuth, async (c) => {
  const rid = requestId();
  const supabase = c.get("supabase");
  const readDb = createServiceClient(c.env) ?? supabase;
  const userId = c.get("user").id;
  const subjectId = String(c.req.query("subject_id") || "").trim();
  const topicId = String(c.req.query("topic_id") || "").trim();
  const rawLimit = Number(c.req.query("limit") || 10);
  const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : 10, 1), 30);
  const mode = String(c.req.query("mode") || "new");
  if (!UUID.test(subjectId) || !UUID.test(topicId)) {
    const { body, status } = fail("VALIDATION_ERROR", "subject_id and topic_id required", 422, rid);
    return c.json(body, status as 422);
  }
  try {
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
    let query = readDb
      .from("questions")
      .select("id,text,type,options,topic_id,module_id,subject_id,difficulty")
      .eq("subject_id", subjectId)
      .eq("topic_id", topicId)
      .eq("is_published", true)
      .is("archived_at", null);
    if (solvedIds.length) query = query.not("id", "in", `(${solvedIds.join(",")})`);
    const { data, error } = await query.order("id", { ascending: true }).limit(limit);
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
        options: publicOptions(normalized, false).map((option, index) => ({ ...option, index })),
      };
    });
    return c.json(ok({ items, mode, limit }, rid));
  } catch (error) {
    console.error("[questions:practice]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Тренировка недоступна", 503, rid);
    return c.json(body, status as 503);
  }
});

questions.post("/answer", requireAuth, async (c) => {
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
      .select("id,type,text,answer,options,explanation,subject_id,topic_id,is_published")
      .eq("id", questionId)
      .eq("is_published", true)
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
    const correctSorted = [...normalized.correct_indexes].sort((a, b) => a - b);
    const selectedSorted = [...selected].sort((a, b) => a - b);
    const isCorrect = correctSorted.length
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
    const status = isCorrect === true ? "completed" : "in_progress";
    const writer = createServiceClient(c.env);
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
          },
          { onConflict: "user_id,question_id" },
        );
      if (stateError) console.error("[questions:answer:state]", stateError);
    }
    return c.json(ok({
      question_id: questionId,
      status,
      is_correct: revealAnswers ? isCorrect : null,
      ...(revealAnswers
        ? {
            correct_indexes: correctSorted,
            correct_keys: normalized.correct_keys,
            answer_display: normalized.answer_display || "",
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

questions.get("/:id", requireAuth, async (c) => {
  const rid = requestId();
  const id = c.req.param("id") || "";
  if (!UUID.test(id)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный ID вопроса", 422, rid);
    return c.json(body, status as 422);
  }
  try {
    // Колоночные гранты миграции 20261209120000 закрывают answer/options для
    // `authenticated`, поэтому карточку читаем сервисным клиентом. Эталон в
    // ответе остаётся под гейтом B-242 (decideQuestionAnswerReveal) ниже, а
    // фильтры is_published/archived_at заданы явно.
    const readDb = createServiceClient(c.env) ?? c.get("supabase");
    const { data, error } = await readDb.from("questions")
      .select("id,text,answer,options,type,difficulty,subject_id,module_id,topic_id,is_published,archived_at,topics(title),subjects(name,slug)")
      .eq("id", id).eq("is_published", true).is("archived_at", null).maybeSingle();
    if (error) throw error;
    if (!data) {
      const { body, status } = fail("NOT_FOUND", "Вопрос не найден", 404, rid);
      return c.json(body, status as 404);
    }
    const topic = Array.isArray((data as any).topics) ? (data as any).topics[0] : (data as any).topics;
    const subject = Array.isArray((data as any).subjects) ? (data as any).subjects[0] : (data as any).subjects;
    const normalized = normalizeQuestion({
      type: (data as any).type,
      text: (data as any).text,
      answer: (data as any).answer,
      options: (data as any).options,
    }, { extractTextOptions: true });
    // B-242: пока идёт незавершённая контрольная по этому вопросу, эталон не
    // уезжает — даже если студент открыл карточку вручную.
    const revealAnswers = decideQuestionAnswerReveal(
      await questionInOpenAttempt(c.get("supabase"), c.get("user").id, id),
    );
    const question = {
      ...data,
      stem: normalized.text,
      text: normalized.text,
      type: normalized.type,
      options: publicOptions(normalized, revealAnswers),
      is_closed: normalized.is_closed,
      closed: normalized.is_closed,
      allow_multiple: normalized.allow_multiple,
      requires_order: normalized.order_indexes.length > 0,
      answer: revealAnswers ? normalized.answer || null : null,
      answer_display: revealAnswers ? normalized.answer_display || "" : "",
      answer_resolution: revealAnswers ? normalized.resolution : null,
      correct_keys: revealAnswers ? normalized.correct_keys : [],
      correct_indexes: revealAnswers ? normalized.correct_indexes : [],
      answer_hidden: !revealAnswers,
      topic: topic?.title || "",
      subject_name: subject?.name || "",
      subject_slug: subject?.slug || null,
      has_answer: Boolean(String(normalized.answer || "").trim()),
    };
    return c.json(ok({ question }, rid));
  } catch (error) {
    console.error("[questions:detail]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Вопрос временно недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});

questions.post("/:id/report", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const supabase = c.get("supabase");
  const id = c.req.param("id");
  // Таблица question_reports хранит reporter_user_id/category/message — не
  // user_id/reason/comment: из-за расхождения колонок вставка падала и любая
  // жалоба заканчивалась «Не удалось отправить жалобу».
  let payload: { reason?: string; comment?: string; category?: string; message?: string } = {};
  try { payload = await c.req.json(); } catch {}
  const requested = String(payload.reason || payload.category || "other").slice(0, 40);
  // CHECK на таблице знает шесть старых причин. Новые («нет вариантов», «нет
  // рисунка») пишем как other, но саму причину сохраняем префиксом в тексте —
  // после миграции ограничения они пойдут отдельными значениями.
  const KNOWN = ["wrong_answer", "wording", "multiple_correct", "no_correct", "typo", "other"];
  const category = KNOWN.includes(requested) ? requested : "other";
  const rawMessage = String(payload.comment || payload.message || "").trim().slice(0, 2000);
  const message = (category === requested ? rawMessage : `[${requested}] ${rawMessage}`.trim()) || null;
  try {
    const { data, error } = await supabase.from("question_reports").insert({ question_id: id, reporter_user_id: user.id, category, message, status: "new" }).select("id").maybeSingle();
    if (error) {
      const { body, status } = fail("DB_UNAVAILABLE", "Не удалось отправить жалобу", 503, rid);
      return c.json(body, status as 503);
    }
    return c.json(ok({ id: data?.id, submitted: true }, rid));
  } catch {
    const { body, status } = fail("DB_UNAVAILABLE", "Не удалось отправить жалобу", 503, rid);
    return c.json(body, status as 503);
  }
});

export default questions;
