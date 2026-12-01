import test from "node:test";
import assert from "node:assert/strict";

import { answersEquivalent, effectTags } from "../src/routes/tests/answer-equivalence.ts";

test("символ и название индуктивного эффекта равнозначны", () => {
  assert.equal(answersEquivalent("индуктивный", "-I"), true);
  assert.equal(answersEquivalent("Индуктивный эффект", "-I"), true);
  assert.equal(answersEquivalent("отрицательный индуктивный", "-I"), true);
  assert.equal(answersEquivalent("-I", "индуктивный"), true);
  assert.equal(answersEquivalent("−I", "-I"), true, "типографский минус");
});

test("знак сравнивается только когда назван в обоих", () => {
  assert.equal(answersEquivalent("+I", "-I"), false);
  assert.equal(answersEquivalent("положительный индуктивный", "-I"), false);
  assert.equal(answersEquivalent("индуктивный", "+I"), true, "знак в эталоне, а в ответе только название");
});

test("мезомерный эффект не путается с индуктивным", () => {
  assert.equal(answersEquivalent("мезомерный", "+M"), true);
  assert.equal(answersEquivalent("мезомерный", "-I"), false);
  assert.equal(answersEquivalent("эффект сопряжения", "-M"), true);
});

test("посторонний текст и пустой ответ не засчитываются", () => {
  assert.equal(answersEquivalent("не знаю", "-I"), false);
  assert.equal(answersEquivalent("", "-I"), false);
  assert.equal(answersEquivalent("электронный эффект", "-I"), false);
});

test("метки эффектов разбираются", () => {
  assert.deepEqual(effectTags("-I"), [{ kind: "inductive", sign: "-" }]);
  assert.deepEqual(effectTags("+M"), [{ kind: "mesomeric", sign: "+" }]);
  assert.deepEqual(effectTags("индуктивный"), [{ kind: "inductive", sign: null }]);
});

test("старая нотация йода J и современная I равнозначны", () => {
  assert.equal(answersEquivalent("CH₃I", "CH₃J"), true);
  assert.equal(answersEquivalent("И₂ + NaOH", "J₂ + NaOH"), true);
  assert.equal(answersEquivalent("индуктивный", "-J"), true, "опечатка -J в ключе");
  assert.equal(answersEquivalent("CH₃I + CH₃-CH₂-CH₂-OH", "CH₃J + CH₃-CH₂-CH₂-OH"), true);
});

test("разные вещества не засчитываются", () => {
  assert.equal(answersEquivalent("CH₃Br", "CH₃J"), false);
  assert.equal(answersEquivalent("пропанол-1", "пропанол-2"), false);
});

test("греческие обозначения: «пи» и π, «сигма» и σ — одно и то же", () => {
  assert.equal(answersEquivalent("пи-пи", "π,π"), true);
  assert.equal(answersEquivalent("π,π", "пи-пи"), true);
  assert.equal(answersEquivalent("пи, пи", "π,π"), true);
  assert.equal(answersEquivalent("сигма", "σ"), true);
  assert.equal(answersEquivalent("пи-пи", "p,π"), false, "тип сопряжения всё ещё различается");
});
