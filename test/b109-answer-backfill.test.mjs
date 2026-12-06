/**
 * B-109: черновик эталонов для 97 строк (`docs/ANSWER-BACKFILL-97-2026-12-05.sql`)
 * должен оставаться безопасным и согласованным с отчётами.
 *
 * Тест ничего не применяет к БД — он проверяет только содержимое файлов:
 *  - ровно 97 UPDATE (73 exam_questions + 24 questions), как в отчёте;
 *  - у каждого UPDATE guard «пишем только в пустой эталон»;
 *  - транзакция заканчивается ROLLBACK, активного COMMIT нет;
 *  - отчёт и инвентаризация называют те же числа.
 *
 * Если кто-то дополнит черновик новыми строками, тест упадёт и потребует
 * обновить отчёт/инвентаризацию — иначе SQL и документы начнут расходиться.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

const sql = read("docs/ANSWER-BACKFILL-97-2026-12-05.sql");
const report = read("docs/ANSWER-BACKFILL-97-2026-12-05.md");
const inventory = read("docs/OPEN-WITHOUT-ANSWER-INVENTORY-2026-12-05.md");

// Операторы в черновике многострочные: UPDATE, SET и WHERE идут разными строками,
// а перед каждым — комментарий-заголовок. Поэтому режем по «точка с запятой +
// перевод строки», убираем комментарии и смотрим оператор целиком.
const statements = sql
  .split(/;[ \t]*(?:\r?\n)/)
  .map((block) =>
    block
      .split(/\r?\n/)
      .filter((line) => !/^\s*--/.test(line))
      .join("\n")
      .trim(),
  )
  .filter(Boolean);
const updates = statements.filter((block) => /^update public\./i.test(block));

const GUARD = /answer is null or btrim\(answer\) = ''/i;

test("B-109: черновик содержит ровно 97 UPDATE — 73 exam_questions и 24 questions", () => {
  assert.equal(updates.length, 97, "ожидалось 97 UPDATE");
  const exam = updates.filter((block) => /^update public\.exam_questions\b/i.test(block)).length;
  const questions = updates.filter((block) => /^update public\.questions\b/i.test(block)).length;
  assert.equal(exam, 73, "exam_questions: 61 физиология + 12 химия");
  assert.equal(questions, 24, "questions: 7 phys_open + 17 hist_mcq");
});

test("B-109: каждый UPDATE пишет только в пустой эталон (guard в WHERE)", () => {
  const guarded = updates.filter((block) => GUARD.test(block));
  assert.equal(guarded.length, 97, "guard обязан быть у каждого UPDATE");
  // UPDATE без SET/WHERE выдал бы синтаксическую структуру «set … where …»
  for (const block of updates) {
    assert.match(block, /\bset\s+answer\s*=/i, "UPDATE должен задавать answer");
    assert.match(block, /\bwhere\b/i, "UPDATE должен иметь WHERE с guard");
  }
});

test("B-109: транзакция по умолчанию откатывается, активного COMMIT нет", () => {
  const lines = sql.split(/\r?\n/).map((line) => line.trim());
  const begins = lines.filter((line) => /^begin;$/i.test(line));
  const rollbacks = lines.filter((line) => /^rollback;$/i.test(line));
  const commits = lines.filter((line) => /^commit;$/i.test(line));
  assert.equal(begins.length, 1, "ровно один BEGIN");
  assert.equal(rollbacks.length, 1, "ровно один ROLLBACK");
  assert.equal(commits.length, 0, "COMMIT включается только после разрешения владельца");

  const beginIndex = lines.findIndex((line) => /^begin;$/i.test(line));
  const rollbackIndex = lines.findIndex((line) => /^rollback;$/i.test(line));
  const updateIndexes = lines
    .map((line, index) => (/^update public\./i.test(line) ? index : -1))
    .filter((index) => index >= 0);
  assert.ok(beginIndex < updateIndexes[0], "BEGIN должен идти до первого UPDATE");
  assert.ok(rollbackIndex > updateIndexes[updateIndexes.length - 1], "ROLLBACK должен быть после последнего UPDATE");
});

test("B-109: отчёт и инвентаризация называют те же 97 / 73 / 24 строки", () => {
  assert.match(report, /97/);
  assert.match(report, /61/);
  assert.match(report, /12/);
  assert.match(report, /17/);
  assert.match(inventory, /1 089/);
  assert.match(inventory, /887/);
  assert.match(inventory, /97 строк/);
  assert.match(inventory, /## 5\./);
  assert.match(report, /ANSWER-BACKFILL-97-2026-12-05\.sql/);
});
