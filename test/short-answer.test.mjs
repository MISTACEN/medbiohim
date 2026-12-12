import test from "node:test";
import assert from "node:assert/strict";

import { gradeShortAnswer, normalizeShortAnswer } from "../workers/api/src/lib/short-answer.ts";

/** Ф9-05: короткий ответ строкой — сравнение как множества или как последовательности. */

test("строгий порядок: «312» верен, «321» — нет", () => {
  assert.equal(gradeShortAnswer("312", "312", {}).is_correct, true);
  assert.equal(gradeShortAnswer("321", "312", {}).is_correct, false);
});

test("any_order: «13» и «31» оба верны, «123» — нет", () => {
  assert.equal(gradeShortAnswer("13", "13", { any_order: true }).is_correct, true);
  assert.equal(gradeShortAnswer("31", "13", { any_order: true }).is_correct, true);
  assert.equal(gradeShortAnswer("123", "13", { any_order: true }).is_correct, false);
});

test("пробелы, запятые и точки не мешают: «3 1 2», «3,1,2», «312.»", () => {
  for (const given of ["3 1 2", "3,1,2", "312.", " 312 "]) {
    assert.equal(gradeShortAnswer(given, "312", {}).is_correct, true, given);
  }
});

test("многозначные ответы: «2, 4, 6» = «246»", () => {
  assert.equal(gradeShortAnswer("2, 4, 6", "246", {}).is_correct, true);
  assert.equal(gradeShortAnswer("2, 4, 6", "246", { any_order: true }).is_correct, true);
});

test("буквенный ответ: регистр и пунктуация не важны", () => {
  assert.equal(gradeShortAnswer("Печень.", "печень", {}).is_correct, true);
  assert.equal(gradeShortAnswer("печен", "печень", {}).is_correct, false);
});

test("пустой ответ неверен, пустой эталон — не оценивается", () => {
  assert.equal(gradeShortAnswer("", "312", {}).is_correct, false);
  assert.equal(gradeShortAnswer("   ", "312", {}).is_correct, false);
  assert.equal(gradeShortAnswer("312", "", {}).is_correct, null);
});

test("нормализация: цифры и буквы остаются, разделители уходят", () => {
  assert.equal(normalizeShortAnswer(" 3,1-2. "), "312");
  assert.equal(normalizeShortAnswer("Фенолфталеин"), "фенолфталеин");
  assert.equal(normalizeShortAnswer("2 4 6"), "246");
});

test("обратная связь объясняет расхождение", () => {
  const wrong = gradeShortAnswer("321", "312", {});
  assert.match(String(wrong.feedback), /312/);
  const right = gradeShortAnswer("312", "312", {});
  assert.match(String(right.feedback), /Верно/);
});
