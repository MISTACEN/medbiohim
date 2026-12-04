/**
 * B-161: повторная сдача ДЗ не упирается в 409, пока работа ждёт проверки.
 *
 * Первая повторная отправка проходила, а вторая падала с «Работа уже сдана и
 * ожидает проверки». Новая версия должна обновлять ту же сдачу; после
 * проверки — создавать новую строку, чтобы история сохранялась.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { planSubmission, isPendingSubmission } from "../src/routes/homework/submit-plan.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const read = (relative) => readFile(path.join(ROOT, relative), "utf8");

test("B-161: ожидающая проверки сдача обновляется, а не блокируется", () => {
  assert.deepEqual(planSubmission([{ id: "s1", status: "submitted" }]), { action: "update", id: "s1" });
  assert.deepEqual(planSubmission([{ id: "s1", status: "on_review" }]), { action: "update", id: "s1" });
});

test("B-161: первая сдача и повтор после проверки создают новую строку", () => {
  assert.deepEqual(planSubmission([]), { action: "insert" });
  assert.deepEqual(planSubmission([{ id: "s1", status: "graded" }]), { action: "insert" });
  assert.deepEqual(planSubmission([{ id: "s1", status: "reviewed" }]), { action: "insert" });
});

test("B-161: при смешанной истории обновляется именно незакрытая сдача", () => {
  const plan = planSubmission([
    { id: "new", status: "graded" },
    { id: "old", status: "submitted" },
  ]);
  assert.deepEqual(plan, { action: "update", id: "old" });
  assert.equal(isPendingSubmission("SUBMITTED"), true);
  assert.equal(isPendingSubmission("graded"), false);
});

test("B-161: маршрут больше не отдаёт «уже сдана и ожидает проверки»", async () => {
  const source = await read("workers/api/src/routes/homework/02-submit.ts");
  assert.ok(source.includes("planSubmission"), "решение о записи вынесено в planSubmission");
  assert.ok(!source.includes("Работа уже сдана и ожидает проверки"), "409 на повторную сдачу убран");
  assert.ok(source.includes('action === "update"'), "повторная сдача обновляет строку");
});
