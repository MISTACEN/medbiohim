import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * У-748: кнопка «В повтор» у неверного вопроса в разборе попытки.
 *
 * Проверяем связку: клик отправляет в существующий путь создания карточек
 * ровно id этого вопроса, а у верного/неоценённого вопроса кнопки нет —
 * «повтор» обещает работу только с ошибкой.
 */
const state = vi.hoisted(() => ({ payload: null as unknown }));
const createCards = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api/client", () => ({
  api: async () => ({ ok: true, data: state.payload }),
}));

vi.mock("@/lib/endpoints", () => ({
  endpoints: { tests: { attemptReview: (id: string) => `/tests/attempts/${id}/review` } },
}));

vi.mock("@/lib/errors", () => ({ describeApiError: () => "ошибка" }));

vi.mock("@/lib/api/tests", () => ({
  createCardsFromAttempt: (...args: unknown[]) => createCards(...args),
}));

vi.mock("@/components/tests/ExplainWithAi", () => ({
  ExplainWithAi: () => <div data-testid="explain" />,
}));

vi.mock("@/components/test-prep/QuestionTraps", () => ({
  QuestionTraps: () => null,
}));

import { AttemptReview } from "@/components/test-prep/AttemptReview";

const WRONG_ID = "11111111-1111-4111-8111-111111111111";
const RIGHT_ID = "22222222-2222-4222-8222-222222222222";

function question(id: string, isCorrect: boolean, label: string) {
  return {
    id,
    type: "single",
    text: `Вопрос ${label}`,
    options: [
      { key: "a", label: "Первый", correct: isCorrect },
      { key: "b", label: "Второй", correct: !isCorrect },
    ],
    answer: isCorrect ? "Первый" : "Первый",
    answer_display: "Первый",
    explanation: null,
    user_answer: isCorrect ? "Первый" : "Второй",
    is_correct: isCorrect,
    answered: true,
  };
}

function payload() {
  return {
    attempt: { id: "a1", test_id: "t1", percent: 50, score: 1, max_score: 2, finished_at: null },
    total: 2,
    wrong: 1,
    questions: [question(WRONG_ID, false, "неверный"), question(RIGHT_ID, true, "верный")],
  };
}

describe("разбор попытки: «В повтор» у неверного вопроса", () => {
  beforeEach(() => {
    createCards.mockReset();
    createCards.mockResolvedValue({ ok: true, data: { pack_id: "p1", card_count: 1 } });
    state.payload = payload();
  });

  it("клик по «В повтор» создаёт карточки ровно по id этого вопроса", async () => {
    render(<AttemptReview attemptId="a1" />);
    const button = await screen.findByRole("button", { name: /В повтор/ });

    fireEvent.click(button);

    await waitFor(() => expect(createCards).toHaveBeenCalledTimes(1));
    expect(createCards).toHaveBeenCalledWith("a1", [WRONG_ID]);
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Готово: 1 карточек"));
  });

  it("кнопка есть только у неверного ответа, у верного её нет", async () => {
    render(<AttemptReview attemptId="a1" />);
    // По умолчанию показаны только ошибки — одна кнопка на один неверный вопрос.
    await waitFor(() => expect(screen.getAllByRole("button", { name: /В повтор/ })).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: /Все вопросы/ }));

    await waitFor(() => expect(screen.getByText(/Вопрос верный/)).toBeTruthy());
    expect(screen.getAllByRole("button", { name: /В повтор/ })).toHaveLength(1);
    expect(screen.getByText("верно")).toBeTruthy();
    expect(screen.getByText("ошибка")).toBeTruthy();
    expect(createCards).not.toHaveBeenCalled();
  });
});
