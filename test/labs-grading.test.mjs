import test from "node:test";
import assert from "node:assert/strict";

// Node 26 исполняет .ts напрямую (type stripping), поэтому проверяем настоящую
// функцию проверки ответов, а не её копию в тесте.
const { gradeAnswer } = await import("../workers/api/src/routes/labs/grading.ts");

test("quiz: совпадение без учёта регистра и пробелов", () => {
  const g = gradeAnswer([{ value: "  Phenol " }], { correct: "phenol" }, 10);
  assert.equal(g.is_correct, true);
  assert.equal(g.score, 10);
  assert.equal(g.graded, true);
});

test("quiz: неверный вариант даёт 0 и объяснение", () => {
  const g = gradeAnswer([{ value: "methyl" }], { correct: "phenol" }, 10);
  assert.equal(g.is_correct, false);
  assert.equal(g.score, 0);
  assert.match(g.feedback, /ожидалось/i);
});

test("calculation: запятая как десятичный разделитель в допуске", () => {
  const g = gradeAnswer([{ value: "25,02" }], { answer: 25, tolerance: 0.05 }, 10);
  assert.equal(g.is_correct, true);
});

test("calculation: выход за абсолютный допуск", () => {
  const g = gradeAnswer([{ value: 25.2 }], { answer: 25, tolerance: 0.05 }, 10);
  assert.equal(g.is_correct, false);
  assert.match(g.feedback, /±/);
});

test("calculation: относительный допуск 3% для 0,1 M", () => {
  assert.equal(gradeAnswer([{ value: 0.098 }], { answer: 0.1, tolerance_pct: 3 }, 10).is_correct, true);
  assert.equal(gradeAnswer([{ value: 0.095 }], { answer: 0.1, tolerance_pct: 3 }, 10).is_correct, false);
});

test("identification: принимается любое из допустимых названий", () => {
  const schema = { accept: ["glomerulus", "клубочек"] };
  assert.equal(gradeAnswer([{ value: "Клубочек" }], schema, 5).is_correct, true);
  assert.equal(gradeAnswer([{ value: "tubule" }], schema, 5).is_correct, false);
});

test("шаг без эталона уходит на ручную проверку и баллов не даёт", () => {
  const g = gradeAnswer([{ text: "свободный ответ" }], null, 10);
  assert.equal(g.graded, false);
  assert.equal(g.score, 0);
  assert.equal(g.grading_status ?? g.is_correct, false);
});

test("нечисловой ответ там, где нужен расчёт", () => {
  const g = gradeAnswer([{ value: "примерно 25" }], { answer: 25, tolerance: 0.05 }, 10);
  assert.equal(g.is_correct, false);
  assert.equal(g.graded, true);
  assert.match(g.feedback, /числовой/);
});

test("балл считается от max_points шага, а не от константы", () => {
  const g = gradeAnswer([{ value: "phenol" }], { correct: "phenol" }, 3);
  assert.equal(g.score, 3);
  assert.equal(g.max_score, 3);
});
