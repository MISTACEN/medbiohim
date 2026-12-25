import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { attachQuestionMedia } from "../../lib/question-media";
import { createServiceClient } from "../../lib/supabase";
import { gradeMatchAnswer, isMatchQuestionType } from "../../lib/match-grading";
import { UUID, invalid, rpcResult } from "./shared";
import { assignmentGate } from "./assignment-gate";
import { applyAnswerStatusPolicy, normalizeAttemptMode, isStrictMode, allQuestionsWithoutAnswer, loadPublishedQuestionStatuses, loadHiddenQuestionIds, questionIsHidden, NO_GRADABLE_QUESTIONS, SELF_CHECK_ONLY_MESSAGE } from "./answer-status";

import type { TestsRouter } from "./types";
import { attachQuestionCases } from "../../lib/cases";

/**
 * У-016: лимит времени назначения доезжает до клиента вместе с попыткой:
 * `time_limit_sec`, `deadline_at` (started_at попытки + лимит) и
 * `remaining_sec`. Дедлайн считается от started_at, который вернул RPC, —
 * у продолженной попытки время уже тикало; новая получает полный лимит.
 */
function attachAssignmentTimeLimit(data: any, timeLimitSec: number): void {
  if (!data || typeof data !== "object") return;
  const roots = [data?.data && typeof data.data === "object" ? data.data : null, data].filter(Boolean);
  for (const root of roots) {
    const attempt = root.attempt;
    if (!attempt || typeof attempt !== "object" || !attempt.started_at) continue;
    const startedAt = Date.parse(String(attempt.started_at));
    if (!Number.isFinite(startedAt)) continue;
    const deadlineMs = startedAt + timeLimitSec * 1000;
    attempt.time_limit_sec = timeLimitSec;
    attempt.deadline_at = new Date(deadlineMs).toISOString();
    attempt.remaining_sec = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
  }
}

/**
 * Ф4-02: соответствия проверяются серверно на финише попытки.
 *
 * Сохранение ответа уже ставит вердикт (ветка `match` в
 * `medbiohim_save_test_answer`), но ответы, сохранённые до миграции, остались
 * с `is_correct = null` и в сумму попытки не попадали. Поэтому перед финишем
 * считаем их здесь и одним вызовом пишем через `medbiohim_apply_match_grades`.
 * Ошибка проверки не блокирует сдачу: SQL-финиш досчитает соответствия сам.
 */
async function applyMatchGrades(c: any, attemptId: string): Promise<void> {
  const db = c.get("supabase");
  try {
    const { data: attempt, error: attemptError } = await db
      .from("test_attempts")
      .select("id,status,question_snapshot")
      .eq("id", attemptId)
      .eq("user_id", c.get("user").id)
      .maybeSingle();
    if (attemptError || !attempt || String(attempt.status) !== "in_progress") return;
    const snapshot: any[] = Array.isArray(attempt.question_snapshot) ? attempt.question_snapshot : [];
    const matchById = new Map<string, any>();
    for (const question of snapshot) {
      if (question?.id && isMatchQuestionType(question?.type)) matchById.set(String(question.id), question);
    }
    if (!matchById.size) return;

    const { data: answers, error: answersError } = await db
      .from("test_answers")
      .select("question_id,answer_text,is_correct")
      .eq("attempt_id", attemptId);
    if (answersError) return;

    const grades = (Array.isArray(answers) ? answers : [])
      .filter((row: any) => row?.is_correct == null && matchById.has(String(row.question_id)))
      .map((row: any) => {
        const question = matchById.get(String(row.question_id));
        const grade = gradeMatchAnswer(question?.answer ?? "", row?.answer_text ?? "");
        return {
          question_id: String(row.question_id),
          is_correct: grade.isCorrect,
          score: grade.score,
          feedback: grade.feedback,
          supported: grade.supported,
        };
      })
      .filter((grade) => grade.supported && grade.is_correct !== null);
    if (!grades.length) return;

    const { error } = await db.rpc("medbiohim_apply_match_grades", { p_attempt_id: attemptId, p_grades: grades });
    if (error) console.warn("[tests:match-grades]", error.message ?? error);
  } catch (gradeError) {
    console.warn("[tests:match-grades]", gradeError);
  }
}

/**
 * SELF-CHECK-GUARD: тест, в котором не осталось ни одного оцениваемого
 * вопроса. В `control`/`exam` такая попытка бессмысленна: политика B-109
 * выбрасывает самопроверки, и студент получал `questions: []` вместо
 * объяснения. Отвечаем 422 в общем конверте ошибок роута (`fail`), а состав
 * теста проверяем до RPC (`loadPublishedQuestionStatuses`, answer-status.ts).
 */
export function registerAttemptRoutes(tests: TestsRouter) {
async function startAttempt(c: any, rid: string, testId: string) {
  const db = c.get("supabase");
  const groupId = c.req.query("group_id");
  if (!UUID.test(testId) || (groupId && !UUID.test(groupId))) return invalid(c, rid, "Некорректный ID теста или группы");
  // B-109: `mode=control|exam` — вопросы без эталона в попытку не попадают,
  // `mode=solution` — попадают с пометкой `answer_status: "missing"`.
  const mode = normalizeAttemptMode(c.req.query("mode"));
  if (mode === null) return invalid(c, rid, "Неизвестный режим попытки: control, exam или solution");
  try {
    // Дедлайн и лимит попыток назначения — до RPC: сама функция их не знает (P-118).
    const gate = await assignmentGate(db, c.get("user").id, testId);
    if (!gate.ok) {
      const { body, status } = fail(gate.code, gate.message, 409, rid);
      return c.json(body, status as 409);
    }
    // SELF-CHECK-GUARD: RPC создаёт попытку (и расходует лимит назначения),
    // поэтому тест из одних самопроверок отсекаем ДО его вызова: в
    // control/exam после политики B-109 в выборке не осталось бы ни одного
    // вопроса, и студент получал бы пустой тест.
    if (isStrictMode(mode)) {
      const composition = await loadPublishedQuestionStatuses(createServiceClient(c.env) ?? db, testId);
      if (allQuestionsWithoutAnswer(composition)) {
        const { body, status } = fail(NO_GRADABLE_QUESTIONS, SELF_CHECK_ONLY_MESSAGE, 422, rid);
        return c.json(body, status as 422);
      }
    }
    const { data, error } = await db.rpc("medbiohim_start_test_attempt", { p_test_id: testId, p_group_id: groupId || null });
    // У-016: лимит времени назначения (если задан) — клиенту вместе с попыткой.
    if (!error && gate.timeLimitSec) attachAssignmentTimeLimit(data, gate.timeLimitSec);
    // B-109: вопросы без эталона не оцениваются, поэтому в контроле и экзамене
    // их не выдаём. Снимок чистим до attachQuestionMedia — лишний вопрос не
    // должен доехать до клиента ни в каком поле.
    // SELF-CHECK-GUARD: пустая после фильтра выборка в строгом режиме — не
    // «тест без вопросов», а тест из одних самопроверок: 422, а не 200 с
    // `questions: []`. Это второй рубеж: первый — проверка состава до RPC
    // (она не срабатывает, если состав прочитать не удалось).
    let strictEmptied = false;
    for (const root of [data as any, (data as any)?.data]) {
      if (!root || typeof root !== "object" || !Array.isArray(root.questions)) continue;
      const before = root.questions.length;
      root.questions = await applyAnswerStatusPolicy(db, root.questions, mode);
      if (isStrictMode(mode) && before > 0 && root.questions.length === 0) strictEmptied = true;
    }
    if (strictEmptied) {
      const { body, status } = fail(NO_GRADABLE_QUESTIONS, SELF_CHECK_ONLY_MESSAGE, 422, rid);
      return c.json(body, status as 422);
    }
    await attachQuestionMedia(db, (data as any)?.questions, createServiceClient(c.env));
    await attachQuestionCases(createServiceClient(c.env) as any, (data as any)?.questions);
    return rpcResult(c, rid, data, error, "Не удалось начать тест", "attempt");
  } catch {
    const { body, status } = fail("ATTEMPT_START_UNAVAILABLE", "Не удалось начать тест", 503, rid);
    return c.json(body, status as 503);
  }
}

tests.post("/:id/start", requireAuth, async (c) => startAttempt(c, requestId(), (c.req.param("id") ?? "")));

tests.post("/:id/attempts", requireAuth, async (c) => startAttempt(c, requestId(), (c.req.param("id") ?? "")));

tests.post("/attempts/:id/answers", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase"), id = (c.req.param("id") ?? "");
  if (!UUID.test(id)) return invalid(c, rid, "Некорректный ID попытки");
  let p: any;
  try { p = await c.req.json(); } catch { return invalid(c, rid, "Некорректный JSON"); }
  if (!p || typeof p !== "object" || Array.isArray(p) || !UUID.test(String(p.question_id || ""))) return invalid(c, rid, "Нужен корректный question_id");
  const answer = p.answer_text !== undefined ? p.answer_text : p.answer;
  if (answer !== null && answer !== undefined && typeof answer !== "string" && typeof answer !== "number" && typeof answer !== "boolean" && !Array.isArray(answer) && typeof answer !== "object") return invalid(c, rid, "Некорректный формат ответа");
  if (typeof answer === "string" && answer.length > 20000) {
    const { body, status } = fail("PAYLOAD_TOO_LARGE", "Ответ слишком длинный", 413, rid);
    return c.json(body, status as 413);
  }
  try {
    const { data, error } = await db.rpc("medbiohim_save_test_answer", { p_attempt_id: id, p_question_id: p.question_id, p_answer_text: answer == null ? null : typeof answer === "string" ? answer : JSON.stringify(answer) });
    if (error) {
      const { body, status } = fail("ANSWER_SAVE_ERROR", "Не удалось сохранить ответ", 503, rid);
      return c.json(body, status as 503);
    }
    return rpcResult(c, rid, data, null, "Не удалось сохранить ответ", "answer", true);
  } catch {
    const { body, status } = fail("ANSWER_SAVE_ERROR", "Не удалось сохранить ответ", 503, rid);
    return c.json(body, status as 503);
  }
});

tests.post("/attempts/:id/finish", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase"), id = (c.req.param("id") ?? "");
  if (!UUID.test(id)) return invalid(c, rid, "Некорректный ID попытки");
  try {
    // Ф4-02: до подсчёта очков выносим вердикты по соответствиям.
    await applyMatchGrades(c, id);
    const { data, error } = await db.rpc("medbiohim_finish_test_attempt", { p_attempt_id: id });
    if (!error) {
      // Фаза 5: завершение теста — событие ленты (сбой записи не влияет на ответ).
      const { logActivity } = await import("../../lib/activity");
      // RPC отвечает {ok, data:{attempt}}, старый формат — {attempt} на верхнем
      // уровне: берём оба, иначе освоенность темы не записывалась.
      const attempt: any = (data as any)?.attempt ?? (data as any)?.data?.attempt ?? null;
      await logActivity(c.env, {
        userId: c.get("user").id,
        kind: "test_finished",
        refId: id,
        payload: attempt
          ? { percent: attempt.percent ?? null, score: attempt.score ?? null, max_score: attempt.max_score ?? null }
          : {},
      });
      // Готовность к событию и слабые темы считаются из user_topic_progress,
      // поэтому лучшая попытка теста обновляет освоенность его темы.
      if (attempt?.test_id) {
        const { recordTopicMastery } = await import("../../lib/topic-mastery");
        await recordTopicMastery(db, c.get("user").id, String(attempt.test_id), attempt.percent);
      }
    }
    return rpcResult(c, rid, data, error, "Не удалось завершить попытку", "attempt");
  } catch {
    const { body, status } = fail("ATTEMPT_FINISH_UNAVAILABLE", "Не удалось завершить попытку", 503, rid);
    return c.json(body, status as 503);
  }
});

tests.post("/attempts/:id/cards", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase"), id = (c.req.param("id") ?? "");
  if (!UUID.test(id)) return invalid(c, rid, "Некорректный ID попытки");
  const MAX_CARDS = 100;
  // «Повторение ошибок»: экран результата присылает id вопросов, отвеченных
  // неверно. Фильтр по снимку попытки — источник правды остаётся на сервере,
  // клиент не может подсунуть чужие вопросы: их просто нет в snapshot.
  let onlyIds: string[] = [];
  let onlyWrong = false;
  try {
    const body: any = await c.req.json();
    if (Array.isArray(body?.question_ids)) {
      onlyIds = body.question_ids.filter((value: unknown) => typeof value === "string" && UUID.test(value)).slice(0, 200);
    }
    // Контрольная не показывает вердикты клиенту, поэтому «карточки по
    // ошибкам» собирает сервер: id берутся из test_answers самой попытки.
    onlyWrong = body?.only_wrong === true;
  } catch {
    // Пустое тело — обычный режим (все вопросы попытки).
  }
  if (onlyWrong && !onlyIds.length) {
    const { data: wrongRows, error: wrongError } = await db
      .from("test_answers")
      .select("question_id,is_correct")
      .eq("attempt_id", id);
    if (wrongError) throw wrongError;
    onlyIds = (wrongRows || [])
      .filter((row: any) => row?.is_correct === false)
      .map((row: any) => String(row.question_id))
      .filter((value: string) => UUID.test(value));
    if (!onlyIds.length) {
      const { body, status } = fail("NO_MISTAKES", "В этой попытке нет ошибок для повторения", 422, rid);
      return c.json(body, status as 422);
    }
  }
  try {
    // Читаем сервисным клиентом: у роли `authenticated` нет доступа к
    // test_attempts, из-за чего роут отвечал 503 «permission denied for table
    // test_attempts» на любой попытке. Фильтр по user_id остаётся — чужую
    // попытку так же не отдадим.
    const readDb = createServiceClient(c.env) ?? db;
    const { data: attempt, error } = await readDb
      .from("test_attempts")
      .select("id,test_id,status,question_snapshot")
      .eq("id", id).eq("user_id", c.get("user").id)
      .maybeSingle();
    if (error) throw error;
    if (!attempt) {
      const { body, status } = fail("NOT_FOUND", "Попытка не найдена", 404, rid);
      return c.json(body, status as 404);
    }
    if (String(attempt.status || "") !== "submitted") {
      const { body, status } = fail("VALIDATION_ERROR", "Сначала завершите тест", 422, rid);
      return c.json(body, status as 422);
    }
    const snapshot: any[] = Array.isArray(attempt.question_snapshot) ? attempt.question_snapshot : [];
    const wanted = new Set(onlyIds);
    const selected = wanted.size ? snapshot.filter((question) => wanted.has(String(question?.id || ""))) : snapshot;
    if (wanted.size && !selected.length) {
      const { body, status } = fail("NO_MISTAKES", "В этой попытке нет ошибок для повторения", 422, rid);
      return c.json(body, status as 422);
    }
    const seen = new Set<string>();
    const items: Array<{ front: string; back: string }> = [];
    // DRAFT-LEAK-SNAPSHOT: в снимке попытки нет признаков публикации вопроса,
    // поэтому черновик (`is_published = false`) и архив (`archived_at != null`)
    // в карточки не пускаем по текущей строке `questions`. Если таблица
    // недоступна — решает сам снимок, как и раньше.
    const hiddenIds = await loadHiddenQuestionIds(readDb, selected.map((question: any) => String(question?.id || "")));
    const visible = selected.filter((question: any) => {
      const id = String(question?.id || "");
      return hiddenIds ? !hiddenIds.has(id) : !questionIsHidden(question);
    });
    for (const question of visible) {
      const front = String(question?.text || "").trim().slice(0, 1000);
      if (!front || seen.has(front)) continue;
      const options = Array.isArray(question?.options) ? question.options : [];
      const correct = options.find((option: any) => option?.correct === true);
      const fallback = String(question?.answer || "").replace(/^Верный ответ:\s*/i, "").trim();
      const back = String(correct?.label || fallback || "").trim().slice(0, 1000);
      if (!back) continue;
      seen.add(front);
      items.push({ front, back });
      if (items.length >= MAX_CARDS) break;
    }
    if (!items.length) {
      const { body, status } = fail("NO_CARDS", "В этой попытке нет вопросов с известным ответом", 422, rid);
      return c.json(body, status as 422);
    }

    // Тест читаем отдельным запросом: встроенный embed `tests(...)` на этой
    // связи PostgREST не разрешал (несколько FK), и роут отвечал 503 на любом
    // тесте — в базе из-за этого был ровно один пакет.
    const { data: testRow } = await db
      .from("tests")
      .select("title,subject_id")
      .eq("id", String((attempt as any)?.test_id || ""))
      .maybeSingle();
    const testTitle = String((testRow as any)?.title || "Тест").slice(0, 150);
    const subjectId = String((testRow as any)?.subject_id || "");
    let subjectSlug: string | null = null;
    if (subjectId && UUID.test(subjectId)) {
      const { data: subject } = await db.from("subjects").select("slug").eq("id", subjectId).limit(1).maybeSingle();
      subjectSlug = subject?.slug ? String(subject.slug) : null;
    }

    // Пакет пишет сервер: у роли `authenticated` нет SELECT-политики на
    // card_packs, и `.select("id")` после insert возвращал ошибку — маршрут
    // отвечал 503 «Не удалось собрать карточки» при любом тесте.
    // Владелец всё равно берётся из проверенного пользователя.
    const writeDb = createServiceClient(c.env) ?? db;
    const { data: pack, error: packError } = await writeDb
      .from("card_packs")
      .insert({
        owner_id: c.get("user").id,
        title: `${wanted.size ? "Из ошибок" : "Из теста"}: ${testTitle}`.slice(0, 200),
        description: wanted.size
          ? `Карточки по вопросам, отвеченным неверно в тесте «${testTitle}».`
          : `Карточки собраны из вопросов теста «${testTitle}» после завершения попытки.`,
        subject_slug: subjectSlug,
        source: "user",
        is_published: false,
        published_at: null,
      })
      .select("id")
      .single();
    if (packError) throw packError;

    const rows = items.map((item, index) => ({ pack_id: pack.id, front: item.front, back: item.back, order_index: index }));
    for (let i = 0; i < rows.length; i += 25) {
      const { error: itemsError } = await writeDb.from("card_pack_items").insert(rows.slice(i, i + 25));
      if (itemsError) throw itemsError;
    }
    return c.json(ok({ pack_id: pack.id, card_count: items.length }, rid), 201);
  } catch (createError) {
    console.error("[tests:attempt-cards]", createError);
    const { body, status } = fail("CARDS_CREATE_FAILED", "Не удалось собрать карточки", 503, rid);
    return c.json(body, status as 503);
  }
});

tests.post("/attempts/:attemptId/answers/:questionId/regrade", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase"), attemptId = (c.req.param("attemptId") ?? ""), questionId = (c.req.param("questionId") ?? "");
  if (!UUID.test(attemptId) || !UUID.test(questionId)) return invalid(c, rid, "Некорректный ID попытки или вопроса");
  try {
    const { data, error } = await db.rpc("medbiohim_regrade_test_answer", { p_attempt_id: attemptId, p_question_id: questionId });
    return rpcResult(c, rid, data, error, "Не удалось повторно проверить ответ", "answer");
  } catch {
    const { body, status } = fail("GRADING_RETRY_ERROR", "Не удалось повторно проверить ответ", 503, rid);
    return c.json(body, status as 503);
  }
});
}
