import { describe, expect, it } from "vitest";
import {
  checkAnswerContent,
  contentPoints,
  contentTokens,
  extractQuantities,
  mechanismSteps,
  numberErrors,
  orderErrors,
  verdictOfScore,
} from "@/lib/colloquium-content-check";

const REFERENCE = `## Что это
Мембрана не пропускает крупные гидрофильные молекулы. Толщина мембраны 7–10 нм.

## Механизм
1) Потенциал-зависимые натриевые каналы открываются, натрий входит в клетку.
2) Натриевые каналы инактивируются, открываются калиевые каналы, калий выходит из клетки.
3) Натрий-калиевый насос восстанавливает ионные градиенты.`;

describe("проверка по содержанию: отрицание", () => {
  it("ответ без «не» там, где эталон отрицает, — противоречие, а не совпадение слов", () => {
    const result = checkAnswerContent({
      reference: REFERENCE,
      keyPoints: ["Мембрана не пропускает крупные гидрофильные молекулы"],
      answer: "Мембрана пропускает крупные гидрофильные молекулы.",
    });
    expect(result.items[0].status).toBe("contradiction");
    expect(result.errors[0].kind).toBe("negation");
    expect(result.errors[0].detail).toContain("Противоречие с эталоном");
    expect(result.score).toBe(0);
    expect(result.verdict).toBe("fail");
  });

  it("тот же тезис с «не» в ответе засчитан", () => {
    const result = checkAnswerContent({
      reference: REFERENCE,
      keyPoints: ["Мембрана не пропускает крупные гидрофильные молекулы"],
      answer: "Мембрана не пропускает крупные гидрофильные молекулы, но пропускает газы и воду.",
    });
    expect(result.items[0].status).toBe("hit");
    expect(result.errors).toEqual([]);
    expect(result.verdict).toBe("pass");
  });

  it("токены переносят отрицание только на слово вплотную после «не»", () => {
    const tokens = contentTokens("Мембрана не пропускает крупные молекулы");
    expect(tokens.find((token) => token.word === "пропускает")?.negated).toBe(true);
    expect(tokens.find((token) => token.word === "крупные")?.negated).toBe(false);
    expect(tokens.find((token) => token.word === "мембрана")?.negated).toBe(false);
  });
});

describe("проверка по содержанию: числа с единицами", () => {
  it("7–10 нм и 5–10 нм — ошибка с ожидаемым и найденным значением", () => {
    const errors = numberErrors("Толщина мембраны 7–10 нм.", "Толщина мембраны 5–10 нм.");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({
      kind: "number",
      expected: "7, 10 нм",
      found: "5, 10 нм",
    });
    expect(errors[0].detail).toContain("Числа с единицей «нм» расходятся");
  });

  it("те же числа не дают ошибки, а величины без единицы не сравниваются", () => {
    expect(numberErrors("Толщина мембраны 7–10 нм.", "Слой 7–10 нм, как в эталоне.")).toEqual([]);
    expect(numberErrors("Толщина мембраны 7–10 нм.", "Слой 5–12 без единицы.")).toEqual([]);
  });

  it("числа с запятой и единицами разбираются в величины", () => {
    const quantities = extractQuantities("pH 5,8–8,0; объём 0,5–1,5 л/сут; 99 % воды.");
    expect(quantities.find((item) => item.unit === "л")).toEqual({ unit: "л", values: [0.5, 1.5] });
    expect(quantities.find((item) => item.unit === "%")).toEqual({ unit: "%", values: [99] });
  });
});

describe("проверка по содержанию: порядок механизма", () => {
  it("шаги механизма вынимаются из блока «## Механизм»", () => {
    const steps = mechanismSteps(REFERENCE);
    expect(steps).toHaveLength(3);
    expect(steps[1]).toContain("калий выходит из клетки");
  });

  it("обратный порядок шагов — ошибка порядка, правильный порядок — нет", () => {
    const right = [
      "Натрий входит в клетку: натриевые каналы открываются.",
      "Калий выходит из клетки: калиевые каналы открываются.",
      "Натрий-калиевый насос восстанавливает ионные градиенты.",
    ].join(" ");
    const wrong = [
      "Калий выходит из клетки: калиевые каналы открываются.",
      "Натрий входит в клетку: натриевые каналы открываются.",
      "Натрий-калиевый насос восстанавливает ионные градиенты.",
    ].join(" ");
    expect(orderErrors(REFERENCE, right)).toEqual([]);
    const errors = orderErrors(REFERENCE, wrong);
    expect(errors).toHaveLength(1);
    expect(errors[0].kind).toBe("order");
    expect(errors[0].detail).toContain("Нарушен порядок механизма");
  });
});

describe("проверка по содержанию: итог", () => {
  it("полный правильный ответ: 100 и pass, без ошибок", () => {
    const answer = [
      "Мембрана не пропускает крупные гидрофильные молекулы.",
      "Толщина мембраны 7–10 нм.",
      "Потенциал-зависимые натриевые каналы открываются, натрий входит в клетку.",
      "Натриевые каналы инактивируются, открываются калиевые каналы, калий выходит из клетки.",
      "Натрий-калиевый насос восстанавливает ионные градиенты.",
    ].join(" ");
    const result = checkAnswerContent({
      reference: REFERENCE,
      keyPoints: [
        "Мембрана не пропускает крупные гидрофильные молекулы",
        "Толщина мембраны 7–10 нм",
      ],
      answer,
    });
    expect(result.errors).toEqual([]);
    expect(result.score).toBe(100);
    expect(result.verdict).toBe("pass");
  });

  it("тезисы без keyPoints берутся из эталона, а пустой ответ — fail", () => {
    expect(contentPoints(REFERENCE).length).toBeGreaterThan(0);
    const result = checkAnswerContent({ reference: REFERENCE, answer: "" });
    expect(result.items.every((item) => item.status === "missing")).toBe(true);
    expect(result.score).toBe(0);
    expect(result.verdict).toBe("fail");
    expect(verdictOfScore(70)).toBe("pass");
    expect(verdictOfScore(35)).toBe("partial");
    expect(verdictOfScore(34)).toBe("fail");
  });
});
