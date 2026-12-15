import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * Уровень уверенности в разборе попытки (Том II).
 *
 * Проверяем показ, а не расчёт: расчёт живёт на воркере (`lib/confidence.ts`),
 * здесь важно, что чип доезжает до карточки вопроса и что «не пробовал» не
 * превращается в пустую подпись.
 */
const state = vi.hoisted(() => ({ payload: null as unknown, onlyWrong: true }));

vi.mock("@/lib/api/client", () => ({
  api: async () => ({ ok: true, data: state.payload }),
}));

vi.mock("@/lib/endpoints", () => ({
  endpoints: { tests: { attemptReview: (id: string) => `/tests/attempts/${id}/review` } },
}));

vi.mock("@/lib/errors", () => ({ describeApiError: () => "ошибка" }));

vi.mock("@/components/tests/ExplainWithAi", () => ({
  ExplainWithAi: () => <div data-testid="explain" />,
}));

import { AttemptReview } from "@/components/test-prep/AttemptReview";

function payload(confidence: string, isCorrect: boolean | null = false) {
  return {
    attempt: { id: "a1", test_id: "t1", percent: 0, score: 0, max_score: 1, finished_at: null },
    total: 1,
    wrong: 1,
    questions: [
      {
        id: "q1",
        text: "Что изображено на электронограмме?",
        options: [{ key: "a", label: "митохондрия", correct: false }, { key: "b", label: "тельце", correct: true }],
        answer: "тельце",
        explanation: null,
        user_answer: "митохондрия",
        is_correct: isCorrect,
        answered: true,
        confidence,
        confidence_label:
          confidence === "apply" ? "применяю" : confidence === "reproduce" ? "воспроизвожу" : confidence === "recognize" ? "узнаю" : "не пробовал",
      },
    ],
  };
}

describe("разбор: уровень уверенности", () => {
  it("уровень «применяю» показывается с пояснением", async () => {
    state.payload = payload("apply");
    render(<AttemptReview attemptId="a1" />);
    await waitFor(() => expect(screen.getByText(/Уверенность:/)).toBeTruthy());
    expect(screen.getByText("применяю")).toBeTruthy();
    expect(screen.getByText(/ошибку разобрали и ответили верно повторно/)).toBeTruthy();
  });

  it("уровень «воспроизвожу» отличает верный ответ без повторения", async () => {
    state.payload = payload("reproduce", true);
    render(<AttemptReview attemptId="a1" />);
    // По умолчанию разбор показывает только ошибки — верный вопрос открываем
    // кнопкой «Все вопросы», иначе проверяли бы пустой экран.
    await waitFor(() => expect(screen.getByRole("button", { name: /Все вопросы/ })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Все вопросы/ }));
    await waitFor(() => expect(screen.getByText("воспроизвожу")).toBeTruthy());
    expect(screen.getByText(/повторения пока не было/)).toBeTruthy();
  });

  it("«не пробовал» не рисуется пустой подписью", async () => {
    state.payload = payload("new");
    render(<AttemptReview attemptId="a1" />);
    await waitFor(() => expect(screen.getByTestId("explain")).toBeTruthy());
    expect(screen.queryByText(/Уверенность:/)).toBeNull();
  });
});
