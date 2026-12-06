/**
 * B-196: шапка `/study` показывала «ДЗ —», «Тесты —», «Общий прогресс —»,
 * потому что `GET /progress` не отдавал `overall_pct`/`homework`/`tests`.
 * Здесь проверяется сборка этой сводки из строк БД.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { buildProgressSummary, countHomeworkDone } from "../src/lib/progress-summary.ts";

test("общий процент — среднее по предметам, пусто — null", () => {
  const summary = buildProgressSummary({
    subjects: [{ percent: 40 }, { percent: "60" }, { percent: 80 }],
    attempts: [],
    homeworks: [],
    homeworkProgress: [],
    homeworkSubmissions: [],
  });
  assert.equal(summary.overall_pct, 60);

  const empty = buildProgressSummary({
    subjects: [],
    attempts: [],
    homeworks: [],
    homeworkProgress: [],
    homeworkSubmissions: [],
  });
  assert.equal(empty.overall_pct, null);
});

test("тесты: все попытки, завершённые и средний балл только по завершённым", () => {
  const summary = buildProgressSummary({
    subjects: [],
    attempts: [
      { status: "submitted", percent: 50 },
      { status: "graded", percent: "70" },
      { status: "in_progress", percent: null },
      { status: "in_progress", percent: null },
    ],
    homeworks: [],
    homeworkProgress: [],
    homeworkSubmissions: [],
  });
  assert.deepEqual(summary.tests, { attempts: 4, finished: 2, avg_score: 60 });
});

test("ДЗ: сданное считается один раз — по сдаче или отметке", () => {
  const homeworks = [{ id: "h1" }, { id: "h2" }, { id: "h3" }];
  const done = countHomeworkDone(
    homeworks,
    [{ homework_id: "h1", completed: true }, { homework_id: "h2", completed: false }],
    [{ homework_id: "h2", status: "submitted" }, { homework_id: "h3", status: "draft" }],
  );
  assert.equal(done, 2, "h1 по отметке, h2 по сдаче, h3 черновик");
});

test("ДЗ вне выборки не искажают счётчик", () => {
  const done = countHomeworkDone(
    [{ id: "h1" }],
    [{ homework_id: "other", completed: true }],
    [{ homework_id: "other", status: "graded" }],
  );
  assert.equal(done, 0);
});

test("полная сводка собирается одной структурой для шапки", () => {
  const summary = buildProgressSummary({
    subjects: [{ percent: 50 }],
    attempts: [{ status: "submitted", percent: 62 }],
    homeworks: [{ id: "h1" }, { id: "h2" }],
    homeworkProgress: [{ homework_id: "h1", completed: true }],
    homeworkSubmissions: [],
  });
  assert.deepEqual(summary, {
    overall_pct: 50,
    homework: { total: 2, done: 1 },
    tests: { attempts: 1, finished: 1, avg_score: 62 },
  });
});
