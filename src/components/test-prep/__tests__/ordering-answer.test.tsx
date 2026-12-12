/**
 * Задание «расставьте по порядку»: эталон — ряд цифр, а не флаг варианта.
 * Проверяем, что клиент собирает верный порядок и показывает его стрелкой.
 */
import { describe, expect, it } from "vitest";

import { answerCorrect, correctKeys, etalonDisplay } from "@/components/test-prep/answers";

const question = {
  id: "q-1",
  type: "mcq",
  requires_order: true,
  answer: "213",
  options: [
    { key: "1", label: "фенол" },
    { key: "2", label: "п-аминофенол" },
    { key: "3", label: "нитрофенол" },
  ],
};

describe("ряд вариантов", () => {
  it("верный порядок берётся из ряда цифр", () => {
    expect(correctKeys(question)).toEqual(["2", "1", "3"]);
  });

  it("эталон показывается стрелкой", () => {
    expect(etalonDisplay(question)).toBe("2) п-аминофенол → 1) фенол → 3) нитрофенол");
  });

  it("сравнение учитывает порядок, а не набор", () => {
    expect(answerCorrect(question, JSON.stringify(["2", "1", "3"]))).toBe(true);
    expect(answerCorrect(question, JSON.stringify(["1", "2", "3"]))).toBe(false);
  });

  it("обычный выбор варианта не путается с рядом", () => {
    const single = { type: "mcq", answer: "2", options: [{ key: "1", label: "a" }, { key: "2", label: "b" }] };
    expect(correctKeys(single)).toEqual([]);
  });
});
