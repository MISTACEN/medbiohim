import test from "node:test";
import assert from "node:assert/strict";

/**
 * У-818: «только мои ошибки» в запуске подготовки.
 *
 * Правило живёт в planner.js: набор ограничивается вопросами, где последний
 * ответ студента неверен. Проверяем именно границы — старые ошибки не должны
 * воскресать после верного повтора, чужие id в набор не попадают.
 */
import { wrongQuestionIds } from "../../../integrations/cloudflare-api/src/planner.js";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";

test("У-818: берёт вопрос, где последний ответ неверен", () => {
  const rows = [
    { question_id: A, is_correct: false, answered_at: "2026-12-14T10:00:00Z" },
    { question_id: B, is_correct: true, answered_at: "2026-12-14T09:00:00Z" },
  ];
  assert.deepEqual([...wrongQuestionIds(rows, [A, B])], [A]);
});

test("У-818: верный повтор снимает вопрос с повтора", () => {
  const rows = [
    { question_id: A, is_correct: true, answered_at: "2026-12-14T12:00:00Z" },
    { question_id: A, is_correct: false, answered_at: "2026-12-14T10:00:00Z" },
  ];
  assert.equal(wrongQuestionIds(rows, [A]).size, 0);
});

test("У-818: неверный повтор снова ставит вопрос в набор", () => {
  const rows = [
    { question_id: A, is_correct: false, answered_at: "2026-12-14T12:00:00Z" },
    { question_id: A, is_correct: true, answered_at: "2026-12-14T10:00:00Z" },
  ];
  assert.deepEqual([...wrongQuestionIds(rows, [A])], [A]);
});

test("У-818: вопросы вне текущего банка не попадают", () => {
  const rows = [
    { question_id: A, is_correct: false, answered_at: "2026-12-14T10:00:00Z" },
    { question_id: C, is_correct: false, answered_at: "2026-12-14T10:00:00Z" },
  ];
  assert.deepEqual([...wrongQuestionIds(rows, [A, B])], [A]);
});

test("У-818: пустые входы не падают", () => {
  assert.equal(wrongQuestionIds([], [A]).size, 0);
  assert.equal(wrongQuestionIds(null, null).size, 0);
  assert.equal(wrongQuestionIds([{ question_id: "", is_correct: false }], [A]).size, 0);
  assert.equal(wrongQuestionIds([{ question_id: A, is_correct: null }], [A]).size, 0);
});
