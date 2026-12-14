import { describe, expect, it } from "vitest";

/**
 * У-767: «только мои ошибки» в банке вопросов.
 *
 * Проверяем чистое правило фильтра: тема и ошибки складываются, id сверяются
 * строками (сервер отдаёт uuid'ы, клиент может прийти числом/строкой), пустой
 * список ошибок не прячет всё подряд.
 */
import { filterBankQuestions, type BankQuestion } from "@/components/tests-hub/bank/model";

function q(id: string, topicTitle: string | null): BankQuestion {
  return { id, text: `вопрос ${id}`, options: [], topicTitle };
}

const QUESTIONS = [
  q("11111111-1111-4111-8111-111111111111", "Эпителии"),
  q("22222222-2222-4222-8222-222222222222", "Эпителии"),
  q("33333333-3333-4333-8333-333333333333", "Мышечная ткань"),
  q("44444444-4444-4444-8444-444444444444", null),
];

describe("У-767: фильтр «только мои ошибки»", () => {
  it("без фильтра показывает всё", () => {
    expect(filterBankQuestions(QUESTIONS, {})).toHaveLength(4);
    expect(filterBankQuestions(QUESTIONS, { topic: "all", mistake: "all" })).toHaveLength(4);
  });

  it("оставляет только вопросы из списка ошибок", () => {
    const visible = filterBankQuestions(QUESTIONS, {
      mistake: "wrong",
      wrongIds: ["22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"],
    });
    expect(visible.map((row) => row.id)).toEqual([
      "22222222-2222-4222-8222-222222222222",
      "33333333-3333-4333-8333-333333333333",
    ]);
  });

  it("тема и ошибки складываются: остаётся пересечение", () => {
    const visible = filterBankQuestions(QUESTIONS, {
      topic: "Эпителии",
      mistake: "wrong",
      wrongIds: ["22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"],
    });
    expect(visible.map((row) => row.id)).toEqual(["22222222-2222-4222-8222-222222222222"]);
  });

  it("пустой список ошибок не прячет вопросы — «ошибок нет» значит пусто только при wrong", () => {
    expect(filterBankQuestions(QUESTIONS, { mistake: "wrong", wrongIds: [] })).toHaveLength(0);
    expect(filterBankQuestions(QUESTIONS, { mistake: "all", wrongIds: [] })).toHaveLength(4);
  });

  it("выбирает тему с вопросами без темы и не падает на null", () => {
    expect(filterBankQuestions(QUESTIONS, { topic: "Мышечная ткань" }).map((row) => row.id)).toEqual([
      "33333333-3333-4333-8333-333333333333",
    ]);
    expect(filterBankQuestions([], { mistake: "wrong", wrongIds: ["x"] })).toHaveLength(0);
  });

  it("сверяет id строками: число в списке ошибок тоже сработает", () => {
    const visible = filterBankQuestions([{ id: "42", text: "q", options: [] }], {
      mistake: "wrong",
      wrongIds: [42 as unknown as string],
    });
    expect(visible).toHaveLength(1);
  });
});
