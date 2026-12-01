import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AttemptRunner } from "@/components/test-prep/AttemptRunner";
import type { AttemptRunnerController } from "@/components/test-prep/useAttemptRunner";

/**
 * B-005: сервер в контрольном режиме до завершения попытки больше не присылает
 * is_correct/score. Раннер обязан показать нейтральное «сохранено», а не
 * «неверно» (null-вердикт раньше красил верный ответ как ошибку).
 */
const question = {
  id: "q1",
  text: "Вопрос",
  options: [{ key: "А", label: "Первый" }, { key: "Б", label: "Второй" }],
  is_closed: true,
};

function page(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    loading: false,
    error: "",
    finished: null,
    questions: [question],
    q: question,
    idx: 0,
    setIdx: vi.fn(),
    answers: { q1: "А" },
    setAnswers: vi.fn(),
    checked: { q1: true },
    entries: [
      { option: { key: "А", label: "Первый" }, key: "А", index: 0, displayLetter: "А" },
      { option: { key: "Б", label: "Второй" }, key: "Б", index: 1, displayLetter: "Б" },
    ],
    isClosed: true,
    isMulti: false,
    selectedKeys: ["А"],
    gradingRow: undefined,
    answeredCount: 1,
    chosenText: "Первый",
    correctText: "",
    subjectSlug: "",
    busy: false,
    toggle: vi.fn(),
    answer: vi.fn(),
    finish: vi.fn(),
    ...overrides,
  } as unknown as AttemptRunnerController;
}

describe("AttemptRunner: нейтральное подтверждение без вердикта", () => {
  it("контрольный режим: ответ сохранён, без «верно/неверно»", () => {
    render(<AttemptRunner page={page({ gradingRow: { question_id: "q1", saved: true } })} />);

    expect(screen.getByText(/Ответ сохранён · результат после завершения/)).toBeInTheDocument();
    expect(screen.queryByText("✓ Верно")).toBeNull();
    expect(screen.queryByText("✗ Неверно")).toBeNull();
  });

  it("ответ без строки grading тоже считается сохранённым", () => {
    render(<AttemptRunner page={page({ gradingRow: undefined })} />);
    expect(screen.getByText(/Ответ сохранён · результат после завершения/)).toBeInTheDocument();
  });

  it("тренировка: вердикт по-прежнему показывается", () => {
    render(<AttemptRunner page={page({ gradingRow: { question_id: "q1", is_correct: true, correct_keys: ["А"] } })} />);
    expect(screen.getByText("✓ Верно")).toBeInTheDocument();
    expect(screen.queryByText(/Ответ сохранён · результат после завершения/)).toBeNull();
  });
});
