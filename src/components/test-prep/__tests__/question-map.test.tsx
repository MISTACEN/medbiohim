import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { QuestionNavigator } from "@/components/test-prep/QuestionNavigator";
import type { PreparationController } from "@/components/test-prep/usePreparation";

/**
 * Карта вопросов: 260 номеров не должны ломать строку, а цвет обязан
 * показывать результат, а не факт клика.
 */
function makePage(total = 260, overrides: Partial<PreparationController> = {}) {
  const questions = Array.from({ length: total }, (_, i) => ({ id: `q${i}`, text: `Вопрос ${i + 1}` }));
  const checked: Record<string, boolean> = {};
  const grading: Record<string, unknown> = {};
  for (let i = 0; i < 10; i += 1) {
    checked[`q${i}`] = true;
    if (i < 6) grading[`q${i}`] = { is_correct: true };
    else if (i < 8) grading[`q${i}`] = { is_correct: false, score: 0.5 };
    else grading[`q${i}`] = { is_correct: false };
  }
  const setIdx = vi.fn();
  const setMarked = vi.fn();
  const currentIdx = Math.min(138, total - 1);
  const page = {
    questions,
    checked,
    grading,
    checking: {},
    marked: { q5: true },
    idx: currentIdx,
    q: questions[currentIdx],
    setIdx,
    setMarked,
    ...overrides,
  } as unknown as PreparationController;
  return { page, setIdx, setMarked };
}

const view = { hideNumbers: false } as never;

describe("карта вопросов", () => {
  it("рисует все 260 номеров и текущий помечает aria-current", () => {
    const { page } = makePage();
    render(<QuestionNavigator page={page} view={view} />);
    expect(screen.getAllByRole("button", { name: /^Вопрос \d+/ })).toHaveLength(260);
    expect(screen.getByRole("button", { name: "Вопрос 139: без ответа" })).toHaveAttribute("aria-current", "step");
  });

  it("цвет показывает результат: верно, частично, ошибка", () => {
    const { page } = makePage();
    render(<QuestionNavigator page={page} view={view} />);
    expect(screen.getByRole("button", { name: "Вопрос 1: верно" })).toHaveAttribute("data-tone", "ok");
    expect(screen.getByRole("button", { name: "Вопрос 7: частично" })).toHaveAttribute("data-tone", "partial");
    expect(screen.getByRole("button", { name: "Вопрос 9: ошибка" })).toHaveAttribute("data-tone", "wrong");
    expect(screen.getByRole("button", { name: "Вопрос 20: без ответа" })).toHaveAttribute("data-tone", "skipped");
  });

  it("легенда считает по факту и клик открывает вопрос", () => {
    const { page, setIdx } = makePage();
    render(<QuestionNavigator page={page} view={view} />);
    expect(screen.getByText(/верно 6/)).toBeInTheDocument();
    expect(screen.getByText(/частично 2/)).toBeInTheDocument();
    expect(screen.getByText(/ошибка 2/)).toBeInTheDocument();
    expect(screen.getByText(/без ответа 250/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Вопрос 50: без ответа" }));
    expect(setIdx).toHaveBeenCalledWith(49);
  });

  it("пометка «для возврата» ставится кликом и видна в подписи", () => {
    const { page, setMarked } = makePage(20);
    render(<QuestionNavigator page={page} view={view} />);
    fireEvent.click(screen.getByRole("button", { name: /Пометить для возврата/ }));
    expect(setMarked).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Вопрос 6: верно, помечен" })).toHaveAttribute("data-marked", "1");
  });
});
