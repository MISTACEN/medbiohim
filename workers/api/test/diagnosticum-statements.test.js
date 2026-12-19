/**
 * У-030: обманки оси «утверждения» (`statementOptions` / `informativeFact`).
 *
 * Раньше обманкой могла стать любая чужая строка `mistakes`, включая обрубки
 * «Хвост» или «Ядро». Теперь в варианты берутся только связные формулировки
 * (≥3 слов и ≥18 символов), и пул собирается из того же раздела, а если там
 * подходящих нет — из остальных препаратов.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  informativeFact,
  statementOptions,
  buildModeQuestion,
} from "../src/routes/diagnosticum/model-questions.ts";

function seeded(seed = 7) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

const wordCount = (value) => value.trim().split(/\s+/).filter(Boolean).length;

const guide = (key, section, mistakes) => ({
  key,
  name: `Препарат ${key}`,
  section,
  system: section,
  mistakes,
  features: [],
  differential: [],
});

const SHORT_FACTS = ["Хвост", "Ядро", "Два слова"];

test("informativeFact: обрубки и короткие строки отбрасываются, связные факты проходят", () => {
  for (const fact of ["", "   ", "Хвост", "Ядро", "Два слова", "Три слова тут"]) {
    assert.equal(informativeFact(fact), false, `«${fact}» не должно считаться утверждением`);
  }
  for (const fact of [
    "Матрица базофильная и однородная",
    "Хондроциты собраны в изогенные группы",
    "  Остеоны с центральным каналом  ",
  ]) {
    assert.equal(informativeFact(fact), true, `«${fact}» — связное утверждение`);
  }
  // Ровно на границе: 3 слова и 18 символов.
  assert.equal("слово слово слово!".length, 18);
  assert.equal(informativeFact("слово слово слово!"), true);
  assert.equal("слово слово слово".length, 17);
  assert.equal(informativeFact("слово слово слово"), false);
});

test("statementOptions: обманки берутся из того же раздела, только связные и без повторов", () => {
  const correct = [
    "Матрица базофильная и однородная",
    "Хондроциты собраны в изогенные группы",
  ];
  const sameSection = [
    guide("elastic-cartilage", "Соединительные ткани", [
      "Матрица содержит эластические волокна", // связный факт
      "Хвост", // обрубок — не вариант
      "Матрица содержит эластические волокна", // повтор пула
    ]),
    guide("bone", "Соединительные ткани", [
      "Остеоны имеют центральный канал", // связный факт
      "Ядро",
    ]),
  ];
  // В других разделах только короткие строки: при доступном же разделе они не нужны.
  const others = [
    guide("liver", "Пищеварительная система", ["Балочное строение"]),
    guide("spleen", "Иммунная система", ["Белая пульпа"]),
  ];

  const fakes = statementOptions(correct, [sameSection, others], seeded(11));
  const sameSectionPool = [
    "Матрица содержит эластические волокна",
    "Остеоны имеют центральный канал",
  ];

  assert.equal(fakes.length, 2, "две обманки на ось утверждений");
  assert.equal(new Set(fakes).size, fakes.length, "обманки не повторяются");
  for (const fake of fakes) {
    assert.ok(sameSectionPool.includes(fake), `обманка «${fake}» не из того же раздела`);
    assert.ok(informativeFact(fake), `обманка «${fake}» должна быть связной`);
    assert.ok(!correct.includes(fake), "верный факт не становится обманкой");
  }
  assert.deepEqual(new Set(fakes), new Set(sameSectionPool));
  for (const fragment of SHORT_FACTS) {
    assert.ok(!fakes.includes(fragment), `обрубок «${fragment}» не попадает в варианты`);
  }
});

test("statementOptions: без связных фактов в разделе берёт чужие, а без них — пусто", () => {
  const correct = [
    "Матрица базофильная и однородная",
    "Хондроциты собраны в изогенные группы",
  ];
  const sameSection = [guide("thin", "Соединительные ткани", ["Хвост", "Ядро"])];
  const others = [
    guide("liver", "Пищеварительная система", [
      "Балочное строение печени",
      "Ядро",
      "Гепатоциты лежат в балках",
    ]),
    guide("blood", "Кровь", ["Безъядерные эритроциты в мазке"]),
  ];

  const fallback = statementOptions(correct, [sameSection, others], seeded(5));
  assert.equal(fallback.length, 2, "две обманки из других разделов");
  const otherPool = [
    "Балочное строение печени",
    "Гепатоциты лежат в балках",
    "Безъядерные эритроциты в мазке",
  ];
  for (const fake of fallback) {
    assert.ok(otherPool.includes(fake), `запасная обманка «${fake}» из других препаратов`);
    assert.ok(informativeFact(fake), "запасная обманка — связная формулировка");
  }
  assert.ok(!fallback.includes(correct[0]) && !fallback.includes(correct[1]));

  const empty = statementOptions(correct, [sameSection], seeded(5));
  assert.deepEqual(empty, [], "если связных чужих фактов нет, обманок нет");
});

test("задание: ось утверждений не показывает обрубки и держит ключ на верных фактах", () => {
  const target = {
    ...guide("hyaline-cartilage", "Соединительные ткани", [
      "Матрица базофильная и однородная",
      "Хондроциты собраны в изогенные группы",
      "По периферии видна надхрящница",
    ]),
    structures: ["hyaline-cartilage-matrix", "chondrocyte-isogenous-group"],
  };
  const sameSection = [
    { ...guide("elastic-cartilage", "Соединительные ткани", []), mistakes: ["Хвост", "Ядро", "Матрица содержит эластические волокна"] },
    { ...guide("bone", "Соединительные ткани", []), mistakes: ["Остеоны с центральным каналом", "Лакуны с остеоцитами"] },
  ];
  const others = [
    { ...guide("liver", "Пищеварительная система", []), mistakes: ["Балочное строение печени", "Гепатоциты с округлыми ядрами"] },
  ];
  const distractorPool = [sameSection[0], sameSection[1], others[0]];

  for (const mode of ["complex", "schema"]) {
    for (const seed of [1, 2, 3, 5, 8, 13]) {
      const built = buildModeQuestion({
        guide: target,
        mode,
        others,
        sameSection,
        distractorPool,
        title: (slug) => slug,
        random: seeded(seed),
        base: { image_card_id: "card-1" },
      });
      assert.ok(built, `${mode}: задание собирается`);
      const part = built.question.parts.find((item) => item.id === "statements");
      assert.ok(part, `${mode}: ось утверждений есть`);

      const labels = part.options.map((option) => option.label);
      assert.equal(new Set(labels).size, labels.length, `${mode}/${seed}: варианты не повторяются`);
      for (const label of labels) {
        assert.ok(wordCount(label) >= 3, `${mode}/${seed}: «${label}» — связное утверждение (≥3 слов)`);
        assert.ok(label.trim().length >= 18, `${mode}/${seed}: «${label}» — связное утверждение (≥18 символов)`);
        for (const fragment of SHORT_FACTS) {
          assert.notEqual(label, fragment, `${mode}/${seed}: обрубок «${fragment}» не в вариантах`);
        }
      }

      const correctIds = new Set(built.answers.parts.statements.correct);
      const correctLabels = part.options
        .filter((option) => correctIds.has(option.id))
        .map((option) => option.label);
      const expected = target.mistakes.slice(0, 3);
      assert.deepEqual(new Set(correctLabels), new Set(expected), `${mode}/${seed}: ключ — верные факты препарата`);

      const fakeLabels = labels.filter((label) => !correctLabels.includes(label));
      assert.ok(fakeLabels.length >= 1, `${mode}/${seed}: есть хотя бы одна обманка`);
      for (const fake of fakeLabels) {
        assert.ok(!expected.includes(fake), `${mode}/${seed}: верный факт не попал в обманки`);
      }
    }
  }
});
