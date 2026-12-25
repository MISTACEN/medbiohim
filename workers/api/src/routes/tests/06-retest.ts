import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { createServiceClient } from "../../lib/supabase";
import { normalizeQuestion, publicOptions } from "../../../../../integrations/cloudflare-api/src/question-format.js";
import { UUID, invalid } from "./shared";
import { NO_ANSWER_STATUSES, loadAnswerStatuses, loadHiddenQuestionIds, questionIsHidden } from "./answer-status";

import type { TestsRouter } from "./types";

/**
 * Проверочный прогон по слабым вопросам завершённой попытки.
 *
 * GET  /tests/retest?attempt=<id> — «до/после» и список вопросов, отвеченных
 *      неверно/частично или не отвеченных вовсе. Только автор попытки:
 *      фильтр `user_id` на сервере, чужая попытка неотличима от несуществующей.
 * POST /tests/retest — создать отдельную попытку-повтор по этим вопросам.
 *      Снимок новой попытки содержит только слабые вопросы; первый результат
 *      остаётся неизменным. Создание идёт через owner-checked RPC
 *      `medbiohim_start_retest_attempt`, прямого insert в test_attempts нет.
 *
 * «До» считается по снимку исходной попытки: correct = вопросы, у которых в
 * test_answers is_correct = true; total = число оцениваемых вопросов снимка
 * (вопросы без эталона — `missing`, `self_check`, см. `NO_ANSWER_STATUSES` —
 * в знаменатель и в «слабые» не входят: оценивать их нечем). Неотвеченные
 * считаются ошибками. «После» = before.correct + исправленные в повторе,
 * но не больше before.total — так «3 из 12 → 11 из 12» читается как
 * «три знал, восемь добрал на повторе, один так и остался слабым».
 */

const MAX_ANSWERS = 1000;

type AnyRow = Record<string, any>;

function nested(value: any): AnyRow | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value && typeof value === "object" ? value : null;
}

/**
 * Колонки retest добавляет миграция 20261205120000. Читаем их отдельным
 * запросом в try/catch: если Worker уехал раньше миграции, GET продолжает
 * отдавать «до», а не падает на неизвестной колонке. Явный список колонок
 * вместо `*` — у authenticated колоночные гранты на test_attempts.
 */
async function attemptLink(db: any, id: string): Promise<AnyRow> {
  try {
    const { data, error } = await db
      .from("test_attempts")
      .select("parent_attempt_id,attempt_kind")
      .eq("id", id)
      .maybeSingle();
    if (error) return {};
    return data ?? {};
  } catch {
    return {};
  }
}

async function findAttempt(db: any, id: string, userId: string): Promise<AnyRow | null> {
  const { data, error } = await db
    .from("test_attempts")
    .select("id,test_id,user_id,status,score,max_score,percent,started_at,finished_at,group_id,session_id,context_version,question_snapshot,tests(id,title,subject_id,subjects(name,slug))")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { ...data, ...(await attemptLink(db, id)) };
}

async function loadAnswers(db: any, attemptId: string): Promise<AnyRow[]> {
  const { data, error } = await db
    .from("test_answers")
    .select("question_id,is_correct,score,grading_status")
    .eq("attempt_id", attemptId)
    .limit(MAX_ANSWERS);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

/** Правильным считаем только явно зачтённый ответ; частичный (score < 1) — слабый. */
function correctQuestionIds(rows: AnyRow[]): Set<string> {
  const ids = new Set<string>();
  for (const row of rows) {
    if (row?.is_correct === true) ids.add(String(row.question_id ?? ""));
  }
  return ids;
}

function presentQuestion(raw: AnyRow, number: number) {
  const normalized = normalizeQuestion(
    {
      type: raw?.type,
      text: raw?.text ?? raw?.body,
      answer: raw?.answer,
      options: raw?.options,
    },
    { extractTextOptions: true },
  );
  const options = publicOptions(normalized, true);
  const correctLabels = options.filter((option: AnyRow) => option.correct === true).map((option: AnyRow) => String(option.label || ""));
  const reference = String(normalized.answer || "")
    .replace(/^Верный ответ:\s*/i, "")
    .trim();
  // Эталон-буква («Б») бесполезен на экране повтора: показываем текст
  // зачтённого варианта, а если вариантов нет — очищенный эталон.
  const answer = correctLabels.join("; ") || reference;
  return {
    id: String(raw?.id || ""),
    number,
    text: String(normalized.text ?? raw?.text ?? ""),
    options,
    answer,
  };
}

async function findRetestAttempt(db: any, sourceId: string, userId: string): Promise<AnyRow | null> {
  // До применения миграции колонки parent_attempt_id ещё нет: GET не должен
  // падать из-за отсутствующего «после», достаточно вернуть «до».
  try {
    const { data, error } = await db
      .from("test_attempts")
      .select("id,status,score,max_score,percent,parent_attempt_id,started_at")
      .eq("parent_attempt_id", sourceId)
      .eq("user_id", userId)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return null;
    return data ?? null;
  } catch {
    return null;
  }
}

/** Статусы, в которых попытка уже сдана и разбор разрешён. */
const FINISHED_ATTEMPT_STATUSES = new Set(["submitted", "graded", "completed", "finished"]);

/**
 * Разбор незавершённой попытки запрещён: снимок содержит эталон всех вопросов,
 * и `GET /tests/retest?attempt=<in_progress>` отдавал флаги `correct` до ответа
 * (ANSWER-FLAGS-LEAK-2026-12-05). Отдельный класс, чтобы маршрут ответил 409, а
 * не «попытка не найдена».
 */
export class AttemptNotFinishedError extends Error {
  readonly code = "ATTEMPT_NOT_FINISHED";
  constructor() {
    super("Попытка ещё не завершена");
    this.name = "AttemptNotFinishedError";
  }
}

export async function buildRetestPayload(db: any, userId: string, attemptId: string): Promise<AnyRow | null> {
  const attempt = await findAttempt(db, attemptId, userId);
  if (!attempt) return null;

  const source = attempt.parent_attempt_id
    ? await findAttempt(db, String(attempt.parent_attempt_id), userId)
    : attempt;
  if (!source) return null;
  // Разбор — только по сданной попытке.
  if (!FINISHED_ATTEMPT_STATUSES.has(String(source.status || "").trim().toLowerCase())) {
    throw new AttemptNotFinishedError();
  }

  const retestRow = attempt.parent_attempt_id
    ? attempt
    : await findRetestAttempt(db, String(attempt.id), userId);

  const snapshot: AnyRow[] = Array.isArray(source.question_snapshot) ? source.question_snapshot : [];
  const sourceAnswers = await loadAnswers(db, String(source.id));
  const correct = correctQuestionIds(sourceAnswers);

  // B-109: у вопроса без эталона (`missing`, `self_check`) нет и не будет
  // оценки, поэтому он не может быть «слабым»: в `total`, `before.correct` и
  // `weak` он не входит. Статус — из `questions` (источник правды), при
  // недоступности таблицы — из поля `answer_status` самого снимка.
  const snapshotIds = snapshot.map((question) => String(question?.id ?? ""));
  const statuses = await loadAnswerStatuses(db, snapshotIds);
  // DRAFT-LEAK-SNAPSHOT: черновой (`is_published = false`) и архивный
  // (`archived_at != null`) вопрос в снимке студенту не показываем — ни в
  // `questions`, ни в счётчиках `total`/`before.correct`/`after`. Признак —
  // из текущей строки `questions`; при недоступности таблицы решает сам снимок.
  const hiddenIds = await loadHiddenQuestionIds(db, snapshotIds);
  const hidden = (question: AnyRow) =>
    hiddenIds ? hiddenIds.has(String(question?.id ?? "")) : questionIsHidden(question);
  const statusOf = (question: AnyRow) =>
    String(statuses?.get(String(question?.id ?? "")) ?? question?.answer_status ?? "").trim().toLowerCase();
  const gradable = snapshot
    .map((question, index) => ({ question, number: index + 1 }))
    .filter(({ question }) => !hidden(question) && !NO_ANSWER_STATUSES.has(statusOf(question)));

  const total = gradable.length;
  const beforeCorrect = gradable.reduce(
    (count, { question }) => count + (correct.has(String(question?.id ?? "")) ? 1 : 0),
    0,
  );

  const weak = gradable.filter(({ question }) => !correct.has(String(question?.id ?? "")));

  let after: { correct: number; total: number } | null = null;
  let retest: AnyRow | null = null;
  if (retestRow) {
    const retestAnswers = await loadAnswers(db, String(retestRow.id));
    const fixedIds = correctQuestionIds(retestAnswers);
    const weakIds = new Set(weak.map(({ question }) => String(question?.id ?? "")));
    const fixed = Array.from(fixedIds).filter((id) => weakIds.has(id)).length;
    after = { correct: Math.min(total, beforeCorrect + fixed), total };
    retest = {
      attempt_id: String(retestRow.id),
      status: retestRow.status ?? null,
      score: retestRow.score ?? null,
      max_score: retestRow.max_score ?? null,
      percent: retestRow.percent ?? null,
      answered: retestAnswers.length,
      fixed,
      still_wrong: Math.max(0, weakIds.size - fixed),
    };
  }

  const test = nested(source.tests);
  const subject = nested(test?.subjects);
  return {
    subject: String(subject?.name || test?.title || "Тест"),
    test: { id: String(source.test_id || ""), title: String(test?.title || "") },
    before: { correct: beforeCorrect, total },
    after,
    retest,
    questions: weak.map(({ question, number }) => presentQuestion(question, number)),
  };
}

export function registerRetestRoutes(tests: TestsRouter) {
  tests.get("/retest", requireAuth, async (c) => {
    const rid = requestId();
    const db = c.get("supabase");
    // У роли authenticated нет SELECT на test_attempts (42501), поэтому историю
    // читает серверный клиент; принадлежность проверяет buildRetestPayload
    // фильтром user_id, чужая попытка неотличима от несуществующей.
    const readDb = createServiceClient(c.env) ?? db;
    const attemptId = c.req.query("attempt") || "";
    if (!UUID.test(attemptId)) return invalid(c, rid, "Некорректный ID попытки");
    try {
      const payload = await buildRetestPayload(readDb, c.get("user").id, attemptId);
      if (!payload) {
        const { body, status } = fail("NOT_FOUND", "Попытка не найдена", 404, rid);
        return c.json(body, status as 404);
      }
      return c.json(ok(payload, rid));
    } catch (error) {
      if (error instanceof AttemptNotFinishedError) {
        const { body, status } = fail("ATTEMPT_NOT_FINISHED", "Сначала завершите попытку — разбор откроется после сдачи", 409, rid);
        return c.json(body, status as 409);
      }
      console.error("[tests:retest]", error);
      const { body, status } = fail("RETEST_UNAVAILABLE", "Не удалось собрать проверочный прогон", 503, rid);
      return c.json(body, status as 503);
    }
  });

  tests.post("/retest", requireAuth, async (c) => {
    const rid = requestId();
    const db = c.get("supabase");
    let input: any = null;
    try {
      input = await c.req.json();
    } catch {
      input = null;
    }
    const attemptId = String(input?.attempt_id ?? input?.attempt ?? c.req.query("attempt") ?? "");
    if (!UUID.test(attemptId)) return invalid(c, rid, "Некорректный ID попытки");
    try {
      const { data, error } = await db.rpc("medbiohim_start_retest_attempt", { p_source_attempt_id: attemptId });
      if (error) {
        const { body, status } = fail("RETEST_START_UNAVAILABLE", "Не удалось начать проверочный прогон", 503, rid);
        return c.json(body, status as 503);
      }
      if (data?.ok === false) {
        const status = [400, 401, 403, 404, 409, 413, 422].includes(Number(data.status)) ? Number(data.status) : 503;
        const code = /^[A-Z0-9_]{1,60}$/.test(String(data.code || "")) ? String(data.code) : "RETEST_START_UNAVAILABLE";
        const { body } = fail(code, String(data.message || "Не удалось начать проверочный прогон").slice(0, 240), status, rid);
        return c.json(body, status as any);
      }
      const created = data?.data?.attempt ?? data?.attempt ?? null;
      if (!created?.id) {
        const { body, status } = fail("RETEST_START_UNAVAILABLE", "Сервис не вернул попытку", 503, rid);
        return c.json(body, status as 503);
      }
      const payload = await buildRetestPayload(createServiceClient(c.env) ?? db, c.get("user").id, String(created.id));
      if (!payload) {
        const { body, status } = fail("RETEST_UNAVAILABLE", "Попытка создана, но недоступна", 503, rid);
        return c.json(body, status as 503);
      }
      return c.json(ok({ ...payload, attempt: created }, rid), 201);
    } catch (error) {
      if (error instanceof AttemptNotFinishedError) {
        const { body, status } = fail("ATTEMPT_NOT_FINISHED", "Сначала завершите попытку — разбор откроется после сдачи", 409, rid);
        return c.json(body, status as 409);
      }
      console.error("[tests:retest:start]", error);
      const { body, status } = fail("RETEST_START_UNAVAILABLE", "Не удалось начать проверочный прогон", 503, rid);
      return c.json(body, status as 503);
    }
  });
}
