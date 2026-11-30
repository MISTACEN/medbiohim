import test from "node:test";
import assert from "node:assert/strict";
import { buildPrompt, parseGrade, PARTIAL_MIN_SCORE } from "../src/routes/tests/open-answer-ai.ts";
import { textOfAiResponse } from "../src/routes/diagnosticum/ai-grade.ts";

test("промпт содержит задание, эталон, пояснение и ответ", () => {
  const prompt = buildPrompt({
    question: "Название пространственной изомерии, обусловленной C=C-связью",
    reference: "Цис-транс-изомерия (геометрическая, π-диастереомерия).",
    explanation: "Углы и расстояния не меняются.",
    answer: "изомерия, при которой группы по разные стороны двойной связи",
  });
  assert.match(prompt, /Задание: .*C=C/);
  assert.match(prompt, /Эталонный ответ: Цис-транс-изомерия/);
  assert.match(prompt, /Пояснение кафедры: Углы/);
  assert.match(prompt, /Ответ студента: изомерия/);
});

test("промпт без пояснения не оставляет пустую строку", () => {
  const prompt = buildPrompt({ question: "q", reference: "r", explanation: "  ", answer: "a" });
  assert.doesNotMatch(prompt, /Пояснение кафедры/);
});

test("разбор JSON от модели: вердикт, балл и чего не хватает", () => {
  const grade = parseGrade(
    '{"verdict":"partial","score":75,"confidence":0.8,"missing":"термин «цис-транс»","reason":"смысл верный, термин не назван"}',
  );
  assert.equal(grade.verdict, "partial");
  assert.equal(grade.score, 75);
  assert.equal(grade.confidence, 0.8);
  assert.match(grade.missing, /цис-транс/);
  assert.ok(grade.score >= PARTIAL_MIN_SCORE);
});

test("JSON в обёртке из markdown тоже разбирается", () => {
  const grade = parseGrade('```json\n{"verdict":"correct","confidence":0.9}\n```');
  assert.equal(grade.verdict, "correct");
  assert.equal(grade.score, 100);
});

test("непонятный ответ модели не даёт ложного вердикта", () => {
  assert.equal(parseGrade('{"verdict":"может быть"}'), null);
  assert.equal(parseGrade(""), null);
});

test("обрезанный JSON разбирается регулярками", () => {
  const grade = parseGrade('verdict: "partial", score: 65, confidence: 0.7, missing: "не названы дисахариды"');
  assert.equal(grade.verdict, "partial");
  assert.equal(grade.score, 65);
  assert.match(grade.missing, /дисахариды/);
});

test("русские ключи и латинские вердикты разбираются", () => {
  const ru = parseGrade('{"вердикт":"correct","балл":95,"уверенность":0.85,"чего не хватает":"детали реакций"}');
  assert.equal(ru.verdict, "correct");
  assert.equal(ru.score, 95);
  assert.match(ru.missing, /детали/);

  assert.equal(parseGrade('Ответ: {"verdict": "partial", "score": 50} — пропущены формулы').verdict, "partial");
  assert.equal(parseGrade("итог: correct").verdict, "correct");
  assert.equal(parseGrade("итог: incorrect").verdict, "incorrect");
});

test("проза вокруг вердикта тоже принимается", () => {
  assert.equal(parseGrade("Ответ верный, студент назвал тот же объект").verdict, "correct");
  assert.equal(parseGrade("Частично верно, пропущены формулы").verdict, "partial");
  assert.equal(parseGrade("Неверно, это другой класс соединений").verdict, "incorrect");
});

test("ответ Workers AI разворачивается из любой формы", () => {
  assert.equal(textOfAiResponse("просто строка"), "просто строка");
  assert.equal(textOfAiResponse({ response: "строка внутри" }), "строка внутри");
  assert.equal(textOfAiResponse({ result: { response: "вложенно" } }), "вложенно");
  const structured = textOfAiResponse({ response: { verdict: "correct", score: 90 } });
  assert.match(structured, /"verdict":"correct"/);
  assert.equal(textOfAiResponse(null), "");
  assert.equal(textOfAiResponse({}), "{}");
});
