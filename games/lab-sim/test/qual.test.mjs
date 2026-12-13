/**
 * Проверки матрицы качественного анализа: без них легко «поправить» реакцию
 * и не заметить, что проба на группу стала положительной у двух веществ.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  REACTIONS, SAMPLES, GROUPS, QUAL_LEVELS,
  reactionFor, keyReagents, gradeSample, levelVerdict,
} from "../src/qual.js";

test("гидрокарбонат даёт газ только у карбоновой кислоты", () => {
  const positives = Object.keys(REACTIONS).filter((group) => REACTIONS[group].nahco3?.positive);
  assert.deepEqual(positives, ["acid"]);
});

test("FeCl₃ даёт признаки у фенола и кислоты, но разные — по цвету и различают", () => {
  assert.match(REACTIONS.phenol.fecl3.observation, /фиолетов/i);
  assert.match(REACTIONS.acid.fecl3.observation, /жёлто-оранжев/i);
  assert.notEqual(REACTIONS.phenol.fecl3.color, REACTIONS.acid.fecl3.color);
  for (const group of ["ketone", "amine", "alcohol", "aldehyde"]) {
    assert.equal(REACTIONS[group].fecl3.positive, false, group);
  }
});

test("Толленс отличает альдегид и альдозу от кетона", () => {
  assert.equal(REACTIONS.aldehyde.tollens.positive, true);
  assert.equal(REACTIONS.aldose.tollens.positive, true);
  assert.equal(REACTIONS.ketone.tollens.positive, false);
});

test("2,4-ДНФГ положителен у всех карбонильных", () => {
  for (const group of ["aldehyde", "ketone", "aldose"]) {
    assert.equal(REACTIONS[group].dnfh.positive, true, group);
  }
  assert.equal(REACTIONS.acid.dnfh.positive, false);
});

test("у каждой пробы есть хотя бы один ключевой реагент", () => {
  for (const sample of SAMPLES) {
    assert.ok(keyReagents(sample.group).length > 0, sample.id);
    assert.ok(GROUPS[sample.group], sample.id);
  }
});

test("неизвестный реагент не роняет игру", () => {
  const reaction = reactionFor("acid", "нет-такого");
  assert.equal(reaction.positive, false);
  assert.match(reaction.observation, /изменений/i);
});

test("оценка: без лишних — 30 и три звезды, каждый лишний — минус 3", () => {
  assert.deepEqual(gradeSample({ correct: true, reagentsUsed: 1, group: "phenol" }), { points: 30, stars: 3, extra: 0 });
  const two = gradeSample({ correct: true, reagentsUsed: 2, group: "phenol" });
  assert.equal(two.points, 27);
  assert.equal(two.stars, 2);
  const mistaken = gradeSample({ correct: false, reagentsUsed: 1, group: "phenol" });
  assert.equal(mistaken.points, 0);
  assert.equal(mistaken.stars, 0);
});

test("уровни зачёта скрывают названия и не дают подсказок", () => {
  const exam = QUAL_LEVELS.find((level) => level.id === "exam");
  assert.equal(exam.known, false);
  assert.equal(exam.hints, false);
  assert.equal(exam.samples, 4);
  const training = QUAL_LEVELS.find((level) => level.id === "training");
  assert.equal(training.known, true);
});

test("итоговые звёзды уровня по доле очков", () => {
  assert.equal(levelVerdict(30, 30).stars, 3);
  assert.equal(levelVerdict(20, 30).stars, 2);
  assert.equal(levelVerdict(10, 30).stars, 1);
  assert.equal(levelVerdict(0, 30).stars, 0);
});
