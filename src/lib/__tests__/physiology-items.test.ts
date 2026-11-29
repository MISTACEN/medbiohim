import { describe, expect, it } from "vitest";

import {
  answersAsSet,
  isCorrectOrder,
  isOrderingQuestion,
  itemAnswer,
  itemText,
  matchAnswerMap,
} from "@/lib/physiologyContent";

describe("позиция самоподготовки", () => {
  it("строка остаётся строкой", () => {
    expect(itemText("Кровь как система, функции крови.")).toBe("Кровь как система, функции крови.");
    expect(itemAnswer("Кровь как система, функции крови.")).toBeNull();
  });

  it("объект отдаёт текст и разбор", () => {
    const item = { text: "Понятие групповой принадлежности крови.", answer: "Подробно…", short: "Кратко…" };
    expect(itemText(item)).toBe("Понятие групповой принадлежности крови.");
    expect(itemAnswer(item)).toEqual({ answer: "Подробно…", short: "Кратко…" });
  });

  it("объект без разбора не показывает пустой блок", () => {
    expect(itemAnswer({ text: "Что-то", answer: "  ", short: "" })).toBeNull();
  });

  it("разбор только с краткой сутью тоже годится", () => {
    expect(itemAnswer({ text: "Что-то", short: "Кратко" })).toEqual({ answer: "", short: "Кратко" });
  });
});

describe("проверка тестовых заданий", () => {
  it("множественный выбор сравнивается как множество", () => {
    expect(answersAsSet("2,3")).toEqual([2, 3]);
    expect(answersAsSet("5")).toEqual([5]);
  });

  it("соответствие разбирается отдельной картой букв", () => {
    expect(matchAnswerMap("А-1; Б-4")).toEqual({ А: [1], Б: [4] });
    expect(matchAnswerMap("А-2,5; Б-1")).toEqual({ А: [2, 5], Б: [1] });
    // одиночные цифры без букв — не соответствие
    expect(answersAsSet("А-1; Б-4")).toEqual([]);
  });

  it("последовательность проверяется по порядку", () => {
    const text = "Расположите в правильном порядке этапы свёртывания:";
    const answer = "3,6,5,1,4,2 (точный порядок)";
    expect(isOrderingQuestion(text, answer)).toBe(true);
    expect(isCorrectOrder([3, 6, 5, 1, 4, 2], answer)).toBe(true);
    expect(isCorrectOrder([3, 6, 5, 1, 2, 4], answer)).toBe(false);
  });
});
