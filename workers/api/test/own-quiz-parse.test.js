/**
 * Разбор ответа модели для «свой конспект → тест».
 *
 * Модели заворачивают JSON в ```json, дают questions/items, путают correct
 * с индексом, иногда добавляют вопросы без верного варианта. Такой вопрос
 * нельзя показывать: студент не сможет проверить себя.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { parseQuizJson } from "../src/routes/own-quiz-parse.ts";

test("обычный JSON с questions", () => {
  const raw = JSON.stringify({
    questions: [
      { text: "Гемоглобин переносит?", options: [{ label: "Кислород", correct: true }, { label: "Жиры", correct: false }], explanation: "по конспекту" },
    ],
  });
  const parsed = parseQuizJson(raw);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].options.filter((option) => option.correct).length, 1);
});

test("JSON в ```json-обёртке", () => {
  const raw = "Вот тест:\n```json\n{\"questions\":[{\"text\":\"Вопрос про кровь\",\"options\":[{\"label\":\"А\",\"correct\":true},{\"label\":\"Б\",\"correct\":false}]}]}\n```";
  assert.equal(parseQuizJson(raw).length, 1);
});

test("correct приходит индексом", () => {
  const raw = JSON.stringify({ questions: [{ text: "Формула воды?", options: ["H2O", "CO2"], correct: 0 }] });
  const parsed = parseQuizJson(raw);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].options[0].correct, true);
});

test("вопрос без верного варианта отбрасывается", () => {
  const raw = JSON.stringify({
    questions: [
      { text: "Плохой вопрос совсем", options: [{ label: "А", correct: false }, { label: "Б", correct: false }] },
      { text: "Хороший вопрос про кровь", options: [{ label: "А", correct: true }, { label: "Б", correct: false }] },
    ],
  });
  assert.equal(parseQuizJson(raw).length, 1);
});

test("мусор вместо JSON не падает", () => {
  assert.deepEqual(parseQuizJson("извините, не могу"), []);
  assert.deepEqual(parseQuizJson(""), []);
});
