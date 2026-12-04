import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TestLayoutNav } from "@/components/test-prep/TestLayoutNav";
import { normalizeTestLayout } from "@/components/test-prep/useTestLayout";
import type { PreparationController } from "@/components/test-prep/usePreparation";

/**
 * Формат тестов из настроек раньше только сохранялся. Тест держит три вида:
 * сетка сверху, колонка слева, список всех заданий — и то, что статусы
 * считаются одинаково.
 */
function makePage(n = 12) {
  const questions = Array.from({ length: n }, (_, i) => ({ id: `q${i}`, text: `Вопрос про кровь номер ${i + 1}` }));
  const checked: Record<string, boolean> = { q0: true, q1: true, q2: true };
  const grading: Record<string, unknown> = { q0: { is_correct: true }, q1: { is_correct: false }, q2: { is_correct: false, score: 0.5 } };
  const setIdx = vi.fn();
  return {
    page: { questions, checked, grading, checking: {}, marked: {}, idx: 0, q: questions[0], setIdx, setMarked: vi.fn() } as unknown as PreparationController,
    setIdx,
  };
}

const view = { hideNumbers: false } as never;

describe("формат тестов", () => {
  it("sidebar: список «номер + статус», клик открывает вопрос", () => {
    const { page, setIdx } = makePage();
    render(<TestLayoutNav page={page} view={view} layout="sidebar" />);
    expect(screen.getByRole("complementary", { name: "Номера вопросов" })).toBeInTheDocument();
    expect(screen.getByText("верно")).toBeInTheDocument();
    expect(screen.getByText("ошибка")).toBeInTheDocument();
    expect(screen.getByText("частично")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Вопрос 5: без ответа" }));
    expect(setIdx).toHaveBeenCalledWith(4);
  });

  it("list: все задания подряд с началом текста", () => {
    const { page } = makePage(30);
    render(<TestLayoutNav page={page} view={view} layout="list" />);
    const rows = screen.getAllByRole("button");
    expect(rows.length).toBe(30);
    expect(screen.getByText(/Вопрос про кровь номер 30/)).toBeInTheDocument();
  });

  it("top: сетка номеров", () => {
    const { page } = makePage(9);
    render(<TestLayoutNav page={page} view={view} layout="top" />);
    expect(screen.getByRole("group", { name: "Номера вопросов" })).toBeInTheDocument();
  });

  it("неизвестное значение настройки не ломает экран", () => {
    expect(normalizeTestLayout("sidebar")).toBe("sidebar");
    expect(normalizeTestLayout("LIST")).toBe("list");
    expect(normalizeTestLayout(undefined)).toBe("top");
    expect(normalizeTestLayout("что-то")).toBe("top");
  });
});
