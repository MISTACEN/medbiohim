import { describe, expect, it } from "vitest";

import {
  generateVariant,
  hashVariantSeed,
  type VariantSourceQuestion,
} from "@/lib/ai/variant-generator";

/**
 * Стр. 112 «Генерация индивидуальных заданий»: сборка варианта — чистая
 * детерминированная функция. Тест держит три свойства:
 *  1) тот же seed → тот же вариант (воспроизводимость для истории попыток);
 *  2) в варианте нет эталона (correct/answer) — защита от утечки ответов;
 *  3) gradeMap согласован с перемешанными вариантами (проверка сервером).
 */
const SOURCES: VariantSourceQuestion[] = [
  {
    id: "q1",
    text: "Какая структура видна на снимке?",
    options: [
      { key: "A", label: "Митохондрия", correct: true },
      { key: "B", label: "Ядро" },
      { key: "C", label: "Аппарат Гольджи" },
    ],
    topic: "Цитология",
  },
  {
    id: "q2",
    text: "Формула глюкозы",
    options: [
      { key: "A", label: "C6H12O6", correct: true },
      { key: "B", label: "C12H22O11" },
    ],
    answer: "C6H12O6",
    topic: "Биохимия",
  },
  { id: "q3", text: "Открытый вопрос про нефрон", options: [], answer: "нефрон" },
  { id: "q4", text: "Сколько камер у сердца?", options: [{ key: "A", label: "4", correct: true }] },
];

describe("generateVariant", () => {
  it("тот же seed и вход дают побитово одинаковый вариант", () => {
    const first = generateVariant("гистология-12", SOURCES);
    const second = generateVariant("гистология-12", SOURCES);
    expect(first.items).toEqual(second.items);
    expect(first.seed).toBe(second.seed);
    expect(first.gradeMap).toEqual(second.gradeMap);
  });

  it("другой seed даёт (почти наверняка) другой порядок и другие ключи", () => {
    const a = generateVariant("seed-a", SOURCES).items.map((item) => item.id).join();
    const b = generateVariant("seed-b", SOURCES).items.map((item) => item.id).join();
    // Два разных seed из четырёх вопросов — порядок обязан отличаться хотя бы раз.
    const differentAcrossSeeds = new Set(
      [1, 2, 3, 4, 5, 6, 7, 8].map((n) => generateVariant(`s${n}`, SOURCES).items.map((i) => i.id).join()),
    );
    expect(a === b || differentAcrossSeeds.size > 1).toBe(true);
    expect(differentAcrossSeeds.size).toBeGreaterThan(1);
  });

  it("в варианте нет эталона: ни correct, ни текста ответа", () => {
    const variant = generateVariant("leak-check", SOURCES);
    const json = JSON.stringify(variant.items);
    expect(json).not.toContain("correct");
    // Поле эталона в вариантах нет вообще (даже пустое).
    expect(json).not.toContain('"answer"');
    // Эталон открытого ответа как самостоятельная строка не просачивается
    // (слово «нефрон» в самом вопросе — легитимный текст задания).
    expect(json).not.toContain('"answer":"нефрон"');
    for (const item of variant.items) {
      for (const option of item.options) {
        expect(Object.keys(option).sort()).toEqual(["key", "label"]);
      }
    }
  });

  it("gradeMap согласован с перемешанными вариантами и несёт эталон открытого", () => {
    const variant = generateVariant("grade", SOURCES);
    expect(Object.keys(variant.gradeMap)).toHaveLength(variant.items.length);
    for (const item of variant.items) {
      const grade = variant.gradeMap[item.id]!;
      const presentableKeys = item.options.map((option) => option.key);
      // Каждый правильный ключ реально существует среди предложенных.
      if (item.options.length > 0) {
        expect(grade.keys.length).toBeGreaterThan(0);
        for (const key of grade.keys) expect(presentableKeys).toContain(key);
      }
    }
    // Эталон открытого ответа живёт только в карте проверки.
    expect(variant.gradeMap.q3!.answer).toBe("нефрон");
  });

  it("limit берёт ровно столько вопросов, сколько попросили, слабые темы первыми", () => {
    const variant = generateVariant("plan-2", SOURCES, { limit: 2, weakTopics: ["Биохимия"] });
    expect(variant.picked).toBe(2);
    expect(variant.offered).toBe(4);
    expect(variant.items[0]!.id).toBe("q2");
    // Остальные — валидные вопросы из списка-источника.
    for (const item of variant.items) expect(SOURCES.some((source) => source.id === item.id)).toBe(true);
  });

  it("мусорные входы не роняют сборку: пусто, битые записи, один вопрос-объект", () => {
    const empty = generateVariant("x", []);
    expect(empty.items).toEqual([]);
    expect(empty.offered).toBe(0);
    const single = generateVariant("y", SOURCES[2]!);
    expect(single.items).toHaveLength(1);
    expect(single.gradeMap[single.items[0]!.id]!.answer).toBe("нефрон");
    const broken = generateVariant("z", [{ id: "", text: "нет id" } as VariantSourceQuestion]);
    expect(broken.items).toEqual([]);
  });

  it("hashVariantSeed согласован с chemistry/practice и устойчив к обрезке", () => {
    expect(hashVariantSeed("")).toBe(hashVariantSeed("0"));
    expect(hashVariantSeed(" a ")).toBe(hashVariantSeed("a"));
    expect(hashVariantSeed("abc")).toBe(hashVariantSeed("abc"));
    expect(hashVariantSeed("abc")).not.toBe(hashVariantSeed("abd"));
    expect(Number.isInteger(hashVariantSeed(42))).toBe(true);
  });
});
