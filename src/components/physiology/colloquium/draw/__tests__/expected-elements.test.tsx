import { describe, expect, it, vi } from "vitest";

vi.mock("@/data/physiology-colloquium.json", () => ({
  default: {
    questions: [
      {
        id: 41,
        title: "Мембрана и ионные каналы",
        keyPoints: [
          "Фосфолипидный бислой",
          { text: "Ионные каналы" },
          { label: "Na⁺/K⁺-насос" },
          "",
        ],
      },
      { id: 42, title: "Пустой вопрос", keyPoints: [] },
    ],
  },
}));

import { getExpectedElements, getQuestionContext, NEUTRAL_HINT } from "../expected-elements";

describe("ожидаемые элементы схемы", () => {
  it("приводит keyPoints к списку строк и убирает пустые", () => {
    expect(getExpectedElements(41)).toEqual([
      "Фосфолипидный бислой",
      "Ионные каналы",
      "Na⁺/K⁺-насос",
    ]);
  });

  it("возвращает заголовок вопроса и пустой список, если keyPoints не заполнены", () => {
    const context = getQuestionContext(42);
    expect(context.title).toBe("Пустой вопрос");
    expect(context.expected).toEqual([]);
  });

  it("не придумывает элементы для неизвестного вопроса", () => {
    expect(getExpectedElements(999)).toEqual([]);
    expect(getQuestionContext(undefined).expected).toEqual([]);
    expect(NEUTRAL_HINT).toMatch(/Нарисуйте схему по вопросу/);
  });
});
