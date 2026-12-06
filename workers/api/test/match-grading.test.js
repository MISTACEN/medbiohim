// Ф4-02: проверка вопросов-соответствий на сервере. Клиент присылает правые
// части по порядку левых, эталон хранится строкой через «|».
import test from "node:test";
import assert from "node:assert/strict";
import {
  gradeMatchAnswer,
  isMatchQuestionType,
  normalizeMatchKey,
  splitMatchParts,
} from "../src/lib/match-grading.ts";

const REFERENCE = "Мотивация|Речь|Память";

test("тип match и его историческое написание matching — один и тот же вопрос", () => {
  assert.equal(isMatchQuestionType("match"), true);
  assert.equal(isMatchQuestionType("MATCHING"), true);
  assert.equal(isMatchQuestionType("mcq"), false);
  assert.equal(isMatchQuestionType(null), false);
});

test("полный верный ответ засчитывается", () => {
  const grade = gradeMatchAnswer(REFERENCE, JSON.stringify(["Мотивация", "Речь", "Память"]));
  assert.equal(grade.supported, true);
  assert.equal(grade.isCorrect, true);
  assert.equal(grade.score, 1);
  assert.equal(grade.correctPairs, 3);
  assert.equal(grade.totalPairs, 3);
  assert.match(grade.feedback, /верно/i);
});

test("регистр, ё/е и лишние пробелы не мешают", () => {
  const grade = gradeMatchAnswer(REFERENCE, JSON.stringify(["  мотивация ", "РЕЧЬ", "Память"]));
  assert.equal(grade.isCorrect, true);
});

test("частичный ответ — неверный, но доля верных пар сохраняется", () => {
  const grade = gradeMatchAnswer(REFERENCE, JSON.stringify(["Мотивация", "Память", "Речь"]));
  assert.equal(grade.isCorrect, false);
  assert.equal(grade.correctPairs, 1);
  assert.equal(grade.totalPairs, 3);
  assert.equal(grade.score, 0.333);
  assert.match(grade.feedback, /1 из 3/);
});

test("перепутанные пары — ноль верных", () => {
  const grade = gradeMatchAnswer(REFERENCE, JSON.stringify(["Память", "Мотивация", "Речь"]));
  assert.equal(grade.isCorrect, false);
  assert.equal(grade.correctPairs, 0);
  assert.equal(grade.score, 0);
});

test("пустой ответ не проходит и не считается ошибкой эталона", () => {
  for (const empty of ["", "[]", JSON.stringify(["", "", ""])]) {
    const grade = gradeMatchAnswer(REFERENCE, empty);
    assert.equal(grade.supported, true);
    assert.equal(grade.isCorrect, false);
    assert.equal(grade.score, 0);
    assert.equal(grade.feedback, "Ответ не указан.");
  }
});

test("без эталона вердикт не выносится", () => {
  const grade = gradeMatchAnswer("", JSON.stringify(["Мотивация"]));
  assert.equal(grade.supported, false);
  assert.equal(grade.isCorrect, null);
  assert.equal(grade.totalPairs, 0);
});

test("старый строковый формат ответа тоже принимается", () => {
  const grade = gradeMatchAnswer(REFERENCE, "Мотивация|Речь|Память");
  assert.equal(grade.isCorrect, true);
});

test("разбор частей: JSON-массив, строка и пустое значение", () => {
  assert.deepEqual(splitMatchParts('["A","B"]'), ["A", "B"]);
  assert.deepEqual(splitMatchParts("A | B"), ["A", "B"]);
  assert.deepEqual(splitMatchParts("A\nB"), ["A", "B"]);
  assert.deepEqual(splitMatchParts(""), []);
});

test("нормализация убирает пунктуацию и приводит ё к е", () => {
  assert.equal(normalizeMatchKey("  Ёжик, «колючий»  "), "ежик колючий");
  assert.equal(normalizeMatchKey(null), "");
});
