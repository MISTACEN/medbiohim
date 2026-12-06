/**
 * B-242: `GET /questions/:id` отдавал эталон любому авторизованному, поэтому
 * во время контрольной его можно было открыть в DevTools по id из попытки.
 * Здесь проверяется правило «вопрос входит в тест с незавершённой попыткой».
 */
import test from "node:test";
import assert from "node:assert/strict";

import { decideQuestionAnswerReveal, questionInOpenAttempt } from "../src/routes/question-answer-gate.ts";

/** Минимальный фейковый Supabase: цепочка select/eq/in/limit → { data, error }.
 *  Неописанные таблицы отдают пустой список: гейт не должен падать на них. */
function fakeDb(tables) {
  return {
    from(name) {
      const result = tables[name] || { data: [], error: null };
      const builder = {
        select() { return builder; },
        eq() { return builder; },
        in() { return builder; },
        limit() { return Promise.resolve(result); },
      };
      return builder;
    },
  };
}

const USER = "00000000-0000-4000-8000-000000000001";
const QUESTION = "00000000-0000-4000-8000-000000000002";

test("вопрос вне незавершённых попыток — эталон можно", async () => {
  const db = fakeDb({
    test_questions: { data: [], error: null },
    test_attempts: { data: [], error: null },
  });
  assert.equal(await questionInOpenAttempt(db, USER, QUESTION), false);
});

test("вопрос в тесте, по которому идёт попытка, — эталон скрыт", async () => {
  const db = fakeDb({
    test_questions: { data: [{ test_id: "test-1" }], error: null },
    test_attempts: { data: [{ id: "attempt-1" }], error: null },
  });
  assert.equal(await questionInOpenAttempt(db, USER, QUESTION), true);
  assert.equal(decideQuestionAnswerReveal(true), false);
});

test("вопрос в тесте, но попытки нет — эталон можно", async () => {
  const db = fakeDb({
    test_questions: { data: [{ test_id: "test-1" }, { test_id: "test-1" }], error: null },
    test_attempts: { data: [], error: null },
  });
  assert.equal(await questionInOpenAttempt(db, USER, QUESTION), false);
  assert.equal(decideQuestionAnswerReveal(false), true);
});

test("открытое назначение без начатой попытки тоже скрывает эталон", async () => {
  const db = fakeDb({
    test_questions: { data: [{ test_id: "test-1" }], error: null },
    test_attempts: { data: [], error: null },
    group_memberships: { data: [{ group_id: "group-1" }], error: null },
    test_assignment_students: { data: [], error: null },
    test_assignments: { data: [{ id: "assign-1", due_at: null, max_attempts: null }], error: null },
  });
  assert.equal(await questionInOpenAttempt(db, USER, QUESTION), true);
});

test("ошибка чтения закрывает показ (fail closed)", async () => {
  const brokenLinks = fakeDb({
    test_questions: { data: null, error: { message: "boom" } },
    test_attempts: { data: [], error: null },
  });
  assert.equal(await questionInOpenAttempt(brokenLinks, USER, QUESTION), true);

  const brokenAttempts = fakeDb({
    test_questions: { data: [{ test_id: "test-1" }], error: null },
    test_attempts: { data: null, error: { message: "boom" } },
  });
  assert.equal(await questionInOpenAttempt(brokenAttempts, USER, QUESTION), true);
});
