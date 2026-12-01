/**
 * B-037: охват тестирований — это люди, а не строки попыток.
 *
 * Прод-симптом: «Сдали 3 из 1 · 300% охват». Студент с max_attempts > 1
 * завершал 3 попытки, и каждая попадала в числитель. Считаем уникальных
 * студентов с завершённой попыткой.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { finishedStudents } from "../src/lib/attempt-stats.ts";

const U1 = "22222222-2222-4222-8222-222222222222";
const U2 = "33333333-3333-4333-8333-333333333333";

test("три попытки одного студента — это один сдавший, а не три", () => {
  const result = finishedStudents([
    { user_id: U1, percent: 40, finished_at: "2026-11-01T10:00:00Z" },
    { user_id: U1, percent: 70, finished_at: "2026-11-02T10:00:00Z" },
    { user_id: U1, percent: 55, finished_at: "2026-11-03T10:00:00Z" },
  ]);
  assert.equal(result.size, 1);
  assert.equal(result.get(U1), 70, "остаётся лучший результат студента");
  assert.ok(result.size <= 1, "числитель не может превысить число назначенных");
});

test("незавершённые попытки не считаются сдачей", () => {
  const result = finishedStudents([
    { user_id: U1, percent: 90, finished_at: null },
    { user_id: U2, percent: 60, finished_at: "2026-11-01T10:00:00Z" },
  ]);
  assert.deepEqual([...result.keys()], [U2]);
});

test("процент без числа не ломает счёт", () => {
  const result = finishedStudents([
    { user_id: U1, percent: null, finished_at: "2026-11-01T10:00:00Z" },
    { user_id: null, percent: 50, finished_at: "2026-11-01T10:00:00Z" },
  ]);
  assert.equal(result.size, 1);
  assert.equal(result.get(U1), 0);
});
