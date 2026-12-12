import test from "node:test";
import assert from "node:assert/strict";

import { gradeLongAnswer, normalizeLongAnswer } from "../workers/api/src/lib/long-answer.ts";

/** Ф9-06: развёрнутый ответ — балл по покрытым шагам эталона и «чего не хватает». */

const STEPS = [
  { id: "1", text: "Обкладочные клетки секретируют HCl", keywords: ["обкладочн", "hcl"] },
  { id: "2", text: "CO2 + H2O → H2CO3 под действием карбоангидразы", keywords: ["карбоангидраз", "угольн"] },
  { id: "3", text: "H+ выходит в просвет, HCO3− в кровь (щелочной сдвиг)", keywords: ["протон", "h+", "бикарбонат", "hco3"] },
  { id: "4", text: "Гистамин и гастрин усиливают секрецию", keywords: ["гистамин", "гастрин"] },
];

test("все шаги раскрыты → 1,0", () => {
  const answer = "Обкладочные клетки секретируют HCl. Угольная кислота образуется карбоангидразой, протон уходит в просвет, бикарбонат в кровь. Гистамин и гастрин усиливают.";
  const result = gradeLongAnswer(answer, STEPS);
  assert.equal(result.score, 1);
  assert.equal(result.covered.length, 4);
  assert.deepEqual(result.missing, []);
});

test("половина шагов → 0,5 и перечень недостающего", () => {
  const result = gradeLongAnswer("Обкладочные клетки секретируют HCl, карбоангидраза помогает.", STEPS);
  assert.equal(result.score, 0.5);
  assert.equal(result.covered.length, 2);
  assert.equal(result.missing.length, 2);
  assert.match(result.missing.join(" "), /H\+|протон|гистамин/i);
});

test("ни одного шага → 0", () => {
  const result = gradeLongAnswer("Не знаю.", STEPS);
  assert.equal(result.score, 0);
  assert.equal(result.covered.length, 0);
});

test("меньше половины шагов → 0", () => {
  const result = gradeLongAnswer("Только гистамин усиливает секрецию.", STEPS);
  assert.equal(result.score, 0);
  assert.equal(result.covered.length, 1);
});

test("без шаблона эталона — null (на ручную проверку)", () => {
  const result = gradeLongAnswer("Любой текст", []);
  assert.equal(result.score, null);
});

test("пустой ответ — 0, все шаги в недостающих", () => {
  const result = gradeLongAnswer("   ", STEPS);
  assert.equal(result.score, 0);
  assert.equal(result.missing.length, 4);
});

test("нормализация: регистр, ё, пунктуация, лишние пробелы", () => {
  assert.equal(normalizeLongAnswer("  ПРОТОН, и Ёмкость.\n\n"), "протон и емкость");
});

test("итоговая строка объясняет балл", () => {
  const result = gradeLongAnswer("Обкладочные клетки секретируют HCl.", STEPS);
  assert.match(result.feedback, /шаг/i);
});
