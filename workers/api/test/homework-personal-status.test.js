/**
 * «Отработки/задания пишутся у всех в группе»: статус выполнения задания —
 * личный, а не групповой.
 *
 * Задание группы — одна строка `homeworks` на всех. Раньше `GET /homeworks` и
 * `/dashboard` отдавали `my_status` из `homeworks.status` (статус самой строки),
 * поэтому вся группа видела одну и ту же отметку. Теперь статус собирается
 * только из строк конкретного `user_id`: homework_progress и
 * homework_submissions.
 *
 * Сценарий теста: два студента одной группы, одно и то же задание.
 *   • студент A отметил «выполнено» (homework_progress.completed = true);
 *   • студент B ничего не сдавал.
 * Ожидание: у A — done, у B — pending, при одинаковой общей строке задания.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  buildPersonalStatuses,
  personalStatusOf,
  withPersonalStatus,
} from "../src/routes/homework/personal-status.ts";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

const STUDENT_A = "11111111-1111-4111-8111-111111111111";
const STUDENT_B = "22222222-2222-4222-8222-222222222222";
const HOMEWORK = { id: "33333333-3333-4333-8333-333333333333", title: "Отработка: нервная ткань", status: "open" };

test("двое студентов в группе: сдавший видит done, не сдававший — pending", () => {
  // Личные строки: только у A есть отметка «выполнено».
  const progressRows = [
    { user_id: STUDENT_A, homework_id: HOMEWORK.id, completed: true, submitted_at: "2026-12-01T10:00:00Z" },
  ];
  const statusesA = buildPersonalStatuses({ userId: STUDENT_A, progressRows, submissionRows: [] });
  const statusesB = buildPersonalStatuses({ userId: STUDENT_B, progressRows, submissionRows: [] });

  const forA = withPersonalStatus(HOMEWORK, statusesA);
  const forB = withPersonalStatus(HOMEWORK, statusesB);

  assert.equal(forA.my_status, "done", "у сдавшего задание выполнено");
  assert.equal(forA.my_completed, true);
  assert.equal(forA.my_status_source, "progress");

  assert.equal(forB.my_status, "pending", "у второго студента та же работа не сдана");
  assert.equal(forB.my_completed, false);
  assert.equal(forB.my_status_source, "none");

  // Общая строка одна и та же — статус выполнения у неё не личный.
  assert.equal(forA.id, forB.id);
  assert.equal(forA.status, "open");
});

test("чужая сдача не подменяет личный статус", () => {
  // Строки обоих студентов в одном ответе: фильтрация по user_id обязательна.
  const submissionRows = [
    { id: "sub-b", user_id: STUDENT_B, homework_id: HOMEWORK.id, status: "graded", grade: 5, submitted_at: "2026-12-02T10:00:00Z" },
  ];
  const statusesA = buildPersonalStatuses({ userId: STUDENT_A, progressRows: [], submissionRows });
  assert.equal(statusesA.has(HOMEWORK.id), false, "сдача другого студента не создаёт статус A");

  const forA = withPersonalStatus(HOMEWORK, statusesA);
  assert.equal(forA.my_status, "pending");
  assert.equal(forA.grade, null);
  assert.equal(forA.submission_id, null);
});

test("личная сдача важнее отметки «выполнено» и отдаёт оценку", () => {
  const graded = personalStatusOf(
    { id: "sub-a", user_id: STUDENT_A, status: "graded", grade: 4, teacher_comment: "ок", submitted_at: "2026-12-03T10:00:00Z" },
    { user_id: STUDENT_A, completed: true, submitted_at: "2026-12-01T10:00:00Z" },
  );
  assert.equal(graded.my_status, "graded");
  assert.equal(graded.my_status_source, "submission");
  assert.equal(graded.grade, 4);
  assert.equal(graded.teacher_comment, "ок");

  const returned = personalStatusOf({ status: "returned" }, undefined);
  assert.equal(returned.my_status, "returned");
  assert.equal(returned.my_completed, true, "работа была сдана и возвращена на доработку");

  const untouched = personalStatusOf(undefined, undefined);
  assert.equal(untouched.my_status, "pending");
  assert.equal(untouched.my_status_source, "none");
});

test("список заданий читает статус только из строк своего user_id", async () => {
  const route = await read("../src/routes/homework/01-create.ts");
  assert.ok(route.includes("buildPersonalStatuses"), "личный статус собирается общим модулем");
  // Оба источника — только свои строки.
  assert.match(route, /\.from\("homework_progress"\)[\s\S]{0,200}\.eq\("user_id", user\.id\)/);
  assert.match(route, /\.from\("homework_submissions"\)[\s\S]{0,240}\.eq\("user_id", user\.id\)/);
  // Прежняя утечка: статус общей строки задания как личный.
  assert.doesNotMatch(route, /my_status:\s*h\.status/);
});

test("главная страница тоже считает статус по студенту", async () => {
  const dashboard = await read("../src/routes/dashboard.ts");
  assert.ok(dashboard.includes("buildPersonalStatuses"));
  assert.match(dashboard, /\.from\("homework_progress"\)[\s\S]{0,200}\.eq\("user_id", user\.id\)/);
  assert.match(dashboard, /\.from\("homework_submissions"\)[\s\S]{0,240}\.eq\("user_id", user\.id\)/);
  assert.doesNotMatch(dashboard, /my_status:\s*h\.status/);
  assert.doesNotMatch(dashboard, /completed_homeworks:\s*0/);
});

test("клиент не читает общий статус задания как «я сдал»", async () => {
  const model = await read("../../../src/components/homework/model.ts");
  assert.doesNotMatch(model, /my_status\s*\|\|\s*h\.status/, "fallback на групповой status убран");
  assert.match(model, /DONE_STATUSES/);
});

test("отметка «выполнено» сохраняется лично за студентом", async () => {
  // Клиент шлёт { done }, сервер раньше читал только { completed } и писал
  // несуществующую колонку status — отметка не сохранялась ни у кого.
  const route = await read("../src/routes/homework/02-submit.ts");
  assert.match(route, /payload\.done/, "сервер принимает клиентский { done }");
  assert.match(route, /completed: completedFlag \?\? progress >= 100/);
  assert.doesNotMatch(
    route,
    /upsert\(\{[\s\S]{0,220}?status:/,
    "в homework_progress нет колонки status — запись с ней падает",
  );

  const client = await read("../../../src/lib/api/homeworks.ts");
  assert.match(client, /setHomeworkDone[\s\S]{0,200}done/, "клиент отправляет { done }");
});
