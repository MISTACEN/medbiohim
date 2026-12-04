/**
 * Мастерство по вопросам после последнего полного теста.
 *
 * Модель: полный тест один раз → слабые вопросы → отработка только их →
 * проверочный прогон. Поэтому источник — последний завершённый полный тест,
 * а не все попытки за всё время.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  buildDrillQueue,
  buildQuestionFacts,
  eventsSince,
  isFullTestAttempt,
  isMastered,
  needsDrill,
  pickSourceAttempt,
  planActionFor,
  topicMastery,
  MASTERED_STREAK,
} from "../src/lib/mastery.ts";

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = (day) => `2026-12-${String(day).padStart(2, "0")}T10:00:00.000+00:00`;
const now = "2026-12-20T10:00:00.000Z";

const fullTest = (id, finished = at(5)) => ({
  id,
  test_id: "test-full",
  test_title: "Полный тест · Физиология крови",
  subject_id: "subj-1",
  topic_id: null,
  status: "submitted",
  percent: 62,
  started_at: finished,
  finished_at: finished,
  question_ids: [U(1), U(2), U(3)],
});

test("источник — последний завершённый полный тест, а не поздняя отработка", () => {
  const picked = pickSourceAttempt([
    { id: "practice-1", test_title: "Отработка · вопрос", topic_id: "t-1", status: "submitted", finished_at: at(12), question_ids: [U(1)] },
    fullTest("full-1", at(5)),
    fullTest("full-2", at(9)),
  ]);
  assert.equal(picked.kind, "full_test");
  assert.equal(picked.attempt.id, "full-2", "берём самый свежий полный прогон");
});

test("без полного прохода честно отдаём последнюю завершённую попытку", () => {
  const picked = pickSourceAttempt([
    { id: "topic-1", test_title: "Тест по теме", topic_id: "t-1", status: "submitted", finished_at: at(8), question_ids: [U(1)] },
    { id: "topic-2", test_title: "Тест по теме", topic_id: "t-1", status: "submitted", finished_at: at(3), question_ids: [U(1)] },
  ]);
  assert.equal(picked.kind, "latest_attempt");
  assert.equal(picked.attempt.id, "topic-1");
  assert.equal(pickSourceAttempt([]), null, "пустая история — не ошибка");
});

test("полный тест: название «Полный тест · …» или тест предмета без темы", () => {
  assert.equal(isFullTestAttempt({ id: "a", test_title: "Полный тест · Физиология дыхания", topic_id: null }), true);
  assert.equal(isFullTestAttempt({ id: "b", test_title: "Спирты. Фенолы — полный тест", topic_id: null }), true);
  assert.equal(isFullTestAttempt({ id: "c", test_title: "Тест по теме", topic_id: null, question_ids: Array.from({ length: 27 }, (_, i) => U(i + 1)) }), true);
  assert.equal(isFullTestAttempt({ id: "d", test_title: "Тест по теме", topic_id: "t-1", question_ids: Array.from({ length: 27 }, (_, i) => U(i + 1)) }), false);
});

test("факты по вопросам: верно/неверно, последняя ошибка, серия верных", () => {
  const facts = buildQuestionFacts([
    { question_id: U(1), is_correct: false, at: at(1), attempt_id: "a1" },
    { question_id: U(1), is_correct: true, at: at(2), attempt_id: "a2" },
    { question_id: U(1), is_correct: true, at: at(3), attempt_id: "a3" },
    { question_id: U(2), is_correct: true, at: at(2), attempt_id: "a2" },
    { question_id: U(2), is_correct: false, at: at(3), attempt_id: "a3" },
    { question_id: U(3), is_correct: null, at: at(4), attempt_id: "a4" },
  ]);
  const f1 = facts.get(U(1));
  assert.equal(f1.correct, 2);
  assert.equal(f1.wrong, 1);
  assert.equal(f1.streak, 2);
  assert.equal(f1.last_correct, true);
  assert.equal(f1.last_error_at, at(1));
  const f2 = facts.get(U(2));
  assert.equal(f2.streak, 0, "ошибка обнуляет серию");
  assert.equal(f2.last_correct, false);
  assert.equal(f2.last_error_at, at(3));
  assert.equal(facts.has(U(3)), false, "неоценённый ответ не выдумывает факт");
});

test("до/после полного теста: прошлые ответы не держат серию, новые закрывают вопрос", () => {
  const events = [
    { question_id: U(1), is_correct: false, at: at(1), attempt_id: "old" },
    { question_id: U(1), is_correct: true, at: at(6), attempt_id: "full" },
    { question_id: U(1), is_correct: true, at: at(7), attempt_id: "drill-1" },
    { question_id: U(1), is_correct: true, at: at(8), attempt_id: "drill-2" },
  ];
  const window = eventsSince(events, at(6));
  assert.equal(window.length, 3, "ошибка до полного теста в окно не попадает");
  const fact = buildQuestionFacts(window).get(U(1));
  assert.equal(fact.streak, 3);
  assert.equal(isMastered(fact), true, "две верных подряд после теста закрывают вопрос");
  const before = buildQuestionFacts(eventsSince(events, "2026-01-01T00:00:00.000Z")).get(U(1));
  assert.equal(before.wrong, 1, "вся история хранит прошлые ошибки отдельно");
});

test("вопрос закрыт только после двух верных подряд", () => {
  const once = { question_id: U(1), answered: 1, correct: 1, wrong: 0, streak: 1, last_correct: true, last_answered_at: at(6), last_error_at: null, last_attempt_id: "a" };
  const twice = { ...once, answered: 2, correct: 2, streak: 2 };
  assert.equal(isMastered(once), false);
  assert.equal(needsDrill(once), true, `серия ${MASTERED_STREAK - 1} — ещё в отработке`);
  assert.equal(isMastered(twice), true);
  assert.equal(needsDrill(twice), false);
  assert.equal(needsDrill({ ...twice, streak: 2, last_correct: false }), true, "новая ошибка снова открывает вопрос");
  assert.equal(needsDrill(undefined), true, "вопрос без ответов — в отработке");
});

test("очередь отработки: давно не повторявшиеся первыми, закрытые не попадают", () => {
  const facts = new Map([
    [U(1), { question_id: U(1), answered: 1, correct: 0, wrong: 1, streak: 0, last_correct: false, last_answered_at: at(2), last_error_at: at(2), last_attempt_id: "a" }],
    [U(2), { question_id: U(2), answered: 1, correct: 0, wrong: 1, streak: 0, last_correct: false, last_answered_at: at(15), last_error_at: at(15), last_attempt_id: "b" }],
    [U(3), { question_id: U(3), answered: 2, correct: 2, wrong: 0, streak: 2, last_correct: true, last_answered_at: at(3), last_error_at: null, last_attempt_id: "c" }],
  ]);
  const queue = buildDrillQueue(
    [
      { question_id: U(1), topic_id: "t-1", topic_title: "Кровь", prompt: "…", from_source: true, fact: facts.get(U(1)) },
      { question_id: U(2), topic_id: "t-1", topic_title: "Кровь", prompt: "…", from_source: true, fact: facts.get(U(2)) },
      { question_id: U(3), topic_id: "t-2", topic_title: "Дыхание", prompt: "…", from_source: true, fact: facts.get(U(3)) },
    ],
    { now, limit: 10 },
  );
  assert.deepEqual(queue.map((item) => item.question_id), [U(1), U(2)], "U(3) закрыт, U(1) не трогали дольше");
  assert.equal(queue[0].days_since, 18);
  assert.match(queue[0].reason, /последний ответ неверен/);
  assert.ok(queue[0].priority > queue[1].priority);
});

test("освоенность темы: закрытый = 1, верный без серии = 0.5, ошибка = 0", () => {
  const stat = topicMastery({
    topic_id: "t-1",
    title: "Кровь",
    question_ids: [U(1), U(2), U(3), U(4)],
    source_weak: new Set([U(2), U(3), U(4)]),
    facts: new Map([
      [U(1), { question_id: U(1), answered: 3, correct: 3, wrong: 0, streak: 3, last_correct: true, last_answered_at: at(15), last_error_at: null, last_attempt_id: "a" }],
      [U(2), { question_id: U(2), answered: 2, correct: 1, wrong: 1, streak: 1, last_correct: true, last_answered_at: at(14), last_error_at: at(6), last_attempt_id: "b" }],
      [U(3), { question_id: U(3), answered: 1, correct: 0, wrong: 1, streak: 0, last_correct: false, last_answered_at: at(7), last_error_at: at(7), last_attempt_id: "c" }],
    ]),
  });
  assert.equal(stat.questions_in_source, 4);
  assert.equal(stat.percent, 38, "1 + 0.5 + 0 + 0 = 1.5 из 4");
  assert.equal(stat.weak_open, 3, "U(2), U(3) и неотвеченный U(4)");
  assert.equal(stat.closed, 0);
  assert.equal(stat.mastered, 1);
  assert.equal(stat.error_share, 2 / 6);
});

test("почему в плане: доля ошибок и дата последней попытки, действие по правилу", () => {
  const drill = planActionFor({
    topic_id: "t-1", title: "Кровь", percent: 25, error_share: 0.5,
    answered: 8, correct: 4, wrong: 4, questions_in_source: 6, weak_open: 3, closed: 0, mastered: 1,
    last_answered_at: at(15), last_error_at: at(14),
  });
  assert.equal(drill.action, "drill");
  assert.match(drill.why, /доля ошибок 50% \(4 из 8\)/);
  assert.match(drill.why, /последняя попытка 15\.12\.2026/);
  assert.match(drill.why, /ещё ошибочных вопросов: 3/);

  const trainer = planActionFor({
    topic_id: "t-2", title: "Дыхание", percent: 60, error_share: 0.25,
    answered: 4, correct: 3, wrong: 1, questions_in_source: 5, weak_open: 2, closed: 0, mastered: 2,
    last_answered_at: at(10), last_error_at: at(9),
  });
  assert.equal(trainer.action, "trainer");

  const review = planActionFor({
    topic_id: "t-3", title: "Пищеварение", percent: 100, error_share: 0,
    answered: 6, correct: 6, wrong: 0, questions_in_source: 6, weak_open: 0, closed: 6, mastered: 6,
    last_answered_at: at(12), last_error_at: null,
  });
  assert.equal(review.action, "review");
  assert.match(review.why, /короткое повторение/);
});

test("эндпоинт отдаёт source_attempt_id и since, читает только свои данные", async () => {
  const route = await readFile(new URL("../src/routes/progress-mastery.ts", import.meta.url), "utf8");
  assert.match(route, /progressMastery\.get\("\/mastery", requireAuth/);
  assert.match(route, /source_attempt_id: mastery\.source\.attempt_id/);
  assert.match(route, /since: mastery\.source\.since/);
  assert.match(route, /SUBJECT_NOT_FOUND/);
  assert.match(route, /DB_UNAVAILABLE/);
  assert.ok(!/user_id\s*[:=]\s*String\(c\.req\.query/.test(route), "user_id не берётся из query");
  const source = await readFile(new URL("../src/lib/mastery-source.ts", import.meta.url), "utf8");
  for (const write of [".insert(", ".update(", ".upsert(", ".delete("]) {
    assert.ok(!source.includes(write), `mastery-source только читает, найден ${write}`);
  }
  assert.match(source, /\.from\("test_attempts"\)/);
  assert.match(source, /\.from\("test_answers"\)/);
  assert.match(source, /\.from\("questions"\)/);
  assert.match(source, /\.eq\("tests\.subject_id", subjectId\)/, "фильтр по предмету — на сервере");
  assert.match(source, /\.eq\("user_id", userId\)/, "серверный клиент читает только попытки пользователя");
  assert.match(route, /createServiceClient\(c\.env\) \?\? supabase/, "test_attempts закрыт для authenticated (42501)");
});

test("план подготовки использует «почему» и действие из мастерства", async () => {
  const plan = await readFile(new URL("../src/routes/study-prep/plan/01-plan.ts", import.meta.url), "utf8");
  const calls = plan.match(/attachMasteryToTopics\(/g) || [];
  assert.equal(calls.length, 2, `обогащение плана в GET и POST, найдено ${calls.length}`);
  const days = await readFile(new URL("../src/routes/study-prep/planning/days.ts", import.meta.url), "utf8");
  assert.match(days, /why: topic\.why \|\| masteryWhy\(topic\.mastery_pct\)/);
});
