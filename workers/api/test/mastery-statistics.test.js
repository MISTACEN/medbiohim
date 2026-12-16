/**
 * Статистика освоения: «отвечено N из M вопросов» — про вопросы, а не про ответы
 * (пак 5, стр. 58).
 *
 * До правки `answered` суммировал ответы-события, и повторный ответ на один
 * вопрос давал «отвечено 3 из 4 вопросов», хотя затронут один вопрос.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { planActionFor, topicMastery } from "../src/lib/mastery.ts";

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = (day) => `2026-12-${String(day).padStart(2, "0")}T10:00:00.000+00:00`;

const fact = (id, { answered, correct, wrong, streak, last_correct, day }) => ({
  question_id: id,
  answered,
  correct,
  wrong,
  streak,
  last_correct,
  last_answered_at: at(day),
  last_error_at: wrong ? at(day) : null,
  last_attempt_id: "a",
});

test("повторные ответы на один вопрос не раздувают «отвечено N из M»", () => {
  const stat = topicMastery({
    topic_id: "t-1",
    title: "Кровь",
    question_ids: [U(1), U(2), U(3), U(4)],
    source_weak: new Set([U(2), U(3), U(4)]),
    facts: new Map([
      // Один вопрос, три ответа подряд — серия 3, вопрос закрыт.
      [U(1), fact(U(1), { answered: 3, correct: 3, wrong: 0, streak: 3, last_correct: true, day: 15 })],
      // Второй вопрос — один ответ, ошибка.
      [U(2), fact(U(2), { answered: 1, correct: 0, wrong: 1, streak: 0, last_correct: false, day: 14 })],
    ]),
  });

  assert.equal(stat.answered, 4, "ответов-событий четыре");
  assert.equal(stat.answered_questions, 2, "затронуто два разных вопроса из четырёх");
  const plan = planActionFor(stat);
  assert.match(plan.why, /отвечено 2 из 4 вопросов теста/);
  assert.doesNotMatch(plan.why, /отвечено 4 из 4/);
});

test("когда ответов больше, чем вопросов, фраза «отвечено» не врёт", () => {
  const stat = topicMastery({
    topic_id: "t-2",
    title: "Дыхание",
    question_ids: [U(1), U(2), U(3), U(4), U(5), U(6)],
    source_weak: new Set(),
    facts: new Map([
      [U(1), fact(U(1), { answered: 3, correct: 2, wrong: 1, streak: 1, last_correct: true, day: 10 })],
      [U(2), fact(U(2), { answered: 3, correct: 1, wrong: 2, streak: 0, last_correct: false, day: 11 })],
      [U(3), fact(U(3), { answered: 2, correct: 2, wrong: 0, streak: 2, last_correct: true, day: 12 })],
    ]),
  });

  assert.equal(stat.answered, 8);
  assert.equal(stat.answered_questions, 3);
  const plan = planActionFor(stat);
  assert.match(plan.why, /отвечено 3 из 6 вопросов теста/);
  assert.doesNotMatch(plan.why, /отвечено 8 из 6/);
});

test("вопрос без ответа не считается затронутым", () => {
  const stat = topicMastery({
    topic_id: "t-3",
    title: "Пищеварение",
    question_ids: [U(1), U(2)],
    source_weak: new Set([U(2)]),
    facts: new Map(),
  });
  assert.equal(stat.answered, 0);
  assert.equal(stat.answered_questions, 0);
  const plan = planActionFor(stat);
  assert.match(plan.why, /ответов пока нет/);
  assert.match(plan.why, /отвечено 0 из 2 вопросов теста/);
});
