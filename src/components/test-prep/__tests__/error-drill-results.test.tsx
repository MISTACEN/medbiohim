import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PreparationResults } from "@/components/test-prep/PreparationResults";
import type { PreparationController } from "@/components/test-prep/usePreparation";

const recordDrillProgress = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, recordDrillProgress };
});

/**
 * Кнопка запуска отработки живёт в итогах: из полного прохода — главная,
 * из короткого среза — вторичная. Число в подписи — реальные слабые вопросы,
 * а не «все вопросы теста».
 */
function makePage(overrides: Partial<PreparationController> = {}) {
  const questions = [
    { id: "q1", is_closed: true, text: "Первый", options: [{ key: "A", label: "верный", correct: true }] },
    { id: "q2", is_closed: true, text: "Второй", options: [{ key: "A", label: "верный", correct: true }] },
    { id: "q3", is_closed: true, text: "Третий", options: [{ key: "A", label: "верный", correct: true }] },
  ];
  return {
    id: "11111111-1111-4111-8111-111111111111",
    questions,
    answers: { q1: '["A"]', q2: '["A"]', q3: '["A"]' },
    checked: { q1: true, q2: true, q3: true },
    grading: { q1: { is_correct: true }, q2: { is_correct: false }, q3: { is_correct: false, score: 0.5 } },
    checking: {},
    marked: {},
    idx: 0,
    q: questions[0],
    setIdx: vi.fn(),
    setMarked: vi.fn(),
    stats: { stats: { correct: 1, total: 3, percent: 33 } },
    meta: { title: "Полный тест", subject: "Химия" },
    ai: null,
    fullPass: true,
    returnHref: "",
    router: { push: vi.fn() },
    ...overrides,
  } as unknown as PreparationController;
}

describe("итоги: кнопка «Отработать ошибки»", () => {
  it("считает слабые вопросы и открывает отработку по ним", () => {
    render(<PreparationResults page={makePage()} />);
    const button = screen.getByRole("button", { name: "Отработать ошибки (2)" });
    expect(button).toHaveClass("btn-primary");

    fireEvent.click(button);
    expect(screen.getByText("Отработка ошибок")).toBeInTheDocument();
    expect(screen.getByText(/закрыто 0 из 2/)).toBeInTheDocument();
  });

  it("в коротком срезе кнопка вторичная", () => {
    render(<PreparationResults page={makePage({ fullPass: false })} />);
    const button = screen.getByRole("button", { name: "Отработать ошибки (2)" });
    expect(button).not.toHaveClass("btn-primary");
  });

  it("без ошибок кнопки нет — отрабатывать нечего", () => {
    render(
      <PreparationResults
        page={makePage({ grading: { q1: { is_correct: true }, q2: { is_correct: true }, q3: { is_correct: true } } })}
      />,
    );
    expect(screen.queryByRole("button", { name: /Отработать ошибки/ })).toBeNull();
  });

  it("проверочный прогон открывается, только когда известен id попытки", () => {
    const attemptId = "22222222-2222-4222-8222-222222222222";
    const push = vi.fn();
    const { rerender } = render(
      <PreparationResults page={makePage({ attemptId, router: { push } as never })} />,
    );

    const button = screen.getByRole("button", { name: "Проверить: прогон по слабым" });
    expect(button).toHaveClass("btn-secondary");
    fireEvent.click(button);
    expect(push).toHaveBeenCalledWith(`/tests/retest/${attemptId}`);

    // Без id попытки проверочный прогон запустить нечем — кнопки нет.
    rerender(<PreparationResults page={makePage()} />);
    expect(screen.queryByRole("button", { name: "Проверить: прогон по слабым" })).toBeNull();
  });

  it("итог отработки уходит в существующий прогресс темы", async () => {
    render(
      <PreparationResults
        page={makePage({
          answers: { q1: '["A"]' },
          checked: { q1: true },
          grading: { q1: { is_correct: false } },
        })}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Отработать ошибки (1)" }));
    for (let answer = 0; answer < 3; answer += 1) {
      fireEvent.click(screen.getByRole("radio"));
      fireEvent.click(screen.getByRole("button", { name: "Проверить" }));
      fireEvent.click(screen.getByRole("button", { name: "Дальше" }));
    }
    await waitFor(() => expect(recordDrillProgress).toHaveBeenCalledWith(
      "11111111-1111-4111-8111-111111111111",
      { closed: 1, total: 1 },
    ));
  });
});
