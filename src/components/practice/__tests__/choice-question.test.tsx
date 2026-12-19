import { describe, expect, it } from "vitest";

import { isChoiceQuestion } from "@/components/practice/model";

/**
 * У-520: `isChoiceQuestion` больше не держит локальные списки алиасов —
 * тип разбирает реестр `@/lib/question-types`. Тест фиксирует поведение,
 * на которое опирается карточка вопроса в практике.
 */
describe("isChoiceQuestion: типы через @/lib/question-types", () => {
  const twoOptions = [{ label: "А" }, { label: "Б" }];

  it.each([["mcq"], ["mc"], ["single"], ["single_choice"], ["single-choice"]])(
    "одиночный выбор %s с вариантами — это выбор",
    (type) => {
      expect(isChoiceQuestion({ type, options: twoOptions })).toBe(true);
    },
  );

  it.each([["multiple"], ["multi"], ["multiple_choice"], ["multiple-choice"], ["multi_select"]])(
    "множественный выбор %s — это выбор, даже если вариант один",
    (type) => {
      expect(isChoiceQuestion({ type, options: [{ label: "А" }] })).toBe(true);
    },
  );

  it.each([["open"], ["text"], ["theory"], ["short_answer"], ["short-answer"], ["case"], ["formula"]])(
    "открытый тип %s не показывает варианты как ответ",
    (type) => {
      expect(isChoiceQuestion({ type, options: twoOptions })).toBe(false);
    },
  );

  it("у одиночного выбора без вариантов выбора нет", () => {
    expect(isChoiceQuestion({ type: "mcq", options: [] })).toBe(false);
  });

  it("неизвестный тип: один вариант — заглушка, два и больше — выбор", () => {
    expect(isChoiceQuestion({ type: "неведомый", options: [{ label: "А" }] })).toBe(false);
    expect(isChoiceQuestion({ type: "неведомый", options: twoOptions })).toBe(true);
  });

  it("пустой тип разбирается как неизвестный", () => {
    expect(isChoiceQuestion({ options: [{ label: "А" }] })).toBe(false);
    expect(isChoiceQuestion({ options: twoOptions })).toBe(true);
  });
});
