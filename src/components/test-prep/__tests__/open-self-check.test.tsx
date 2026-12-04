import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SelfCheck } from "@/components/test-prep/SelfCheck";
import { questionView, scoreSummary } from "@/components/test-prep/view";
import { mapTone } from "@/components/test-prep/result-tone";
import { weakQuestionIds } from "@/components/test-prep/error-drill";

/**
 * Развёрнутый открытый ответ: после ответа показываем эталон и просим студента
 * сверить смысл. Выбор — его, и он честно подписан «самопроверка»; без выбора
 * вопрос остаётся pending и не считается ни верным, ни ошибочным.
 */

const REFERENCE =
  "Потенциал действия начинается с деполяризации мембраны: натриевые каналы открываются, ионы Na+ входят в клетку. Затем калий выходит, и происходит реполяризация.";

const openQuestion = {
  id: "q-long",
  text: "Опишите фазы потенциала действия",
  is_closed: false,
  answer_kind: "extended",
  options: [],
};

function viewWith(grading: Record<string, unknown>) {
  return questionView({
    q: openQuestion,
    questions: [openQuestion],
    idx: 0,
    answers: { "q-long": "своими словами" },
    grading,
    checked: { "q-long": true },
    checking: {},
    experience: "prepare",
  });
}

const pending = {
  "q-long": {
    is_correct: null,
    score: null,
    grading_status: "pending",
    grading_source: "self_check",
    answer_kind: "extended",
    answer_display: REFERENCE,
    matched_terms: ["мембраны"],
    missing_terms: ["реполяризация", "натриевые"],
  },
};

const matched = {
  "q-long": {
    is_correct: true,
    score: 100,
    grading_status: "manual",
    grading_source: "self_check",
    answer_kind: "extended",
    answer_display: REFERENCE,
  },
};

describe("самопроверка развёрнутого ответа", () => {
  it("после ответа показывает эталон и кнопки, а не «не засчитано»", () => {
    const view = viewWith(pending);
    expect(view.isOpen).toBe(true);
    expect(view.openKind).toBe("extended");
    expect(view.selfCheck).toBe(true);
    expect(view.selfAssessed).toBeNull();
    expect(view.correct).toBe(false);
    // Это не сбой автопроверки: вопрос ждёт решения студента.
    expect(view.unresolved).toBe(false);
    expect(view.reference).toBe(REFERENCE);
  });

  it("выбор студента помечен как самопроверка, а не автопроверка", () => {
    const view = viewWith(matched);
    expect(view.selfCheck).toBe(false);
    expect(view.selfAssessed).toBe("matched");
    expect(view.correct).toBe(true);
  });

  it("кнопки возвращают выбранный вердикт и не прячут, что проверка ручная", () => {
    const onChoose = vi.fn();
    render(
      <SelfCheck
        matchedTerms={["мембраны"]}
        missingTerms={["реполяризация", "натриевые"]}
        onChoose={onChoose}
      />,
    );
    expect(screen.getByTestId("self-check")).toBeInTheDocument();
    expect(screen.getByText(/не автоматическая проверка/i)).toBeInTheDocument();
    expect(screen.getByTestId("self-check-terms")).toHaveTextContent(/1 из 3/);

    fireEvent.click(screen.getByRole("button", { name: "Совпало по смыслу" }));
    expect(onChoose).toHaveBeenCalledWith("matched");
    fireEvent.click(screen.getByRole("button", { name: "Не совпало" }));
    expect(onChoose).toHaveBeenLastCalledWith("not_matched");
  });

  it("прогресс не считает незавершённую самопроверку верной", () => {
    const summary = scoreSummary(
      [{ id: "q-long" }],
      pending,
      { "q-long": true },
    );
    // Ответ сохранён, но вердикта нет: ни «верно», ни «ошибка».
    expect(summary.counted).toBe(0);
    expect(summary.correctCount).toBe(0);
    expect(summary.wrongCount).toBe(0);
    expect(mapTone({ answered: true, grading: pending["q-long"] })).toBe("self_check");
  });

  it("вопрос, ждущий самопроверки, не попадает в ошибки для отработки", () => {
    const ids = weakQuestionIds(
      [{ id: "q-long" }],
      { "q-long": "своими словами" },
      pending,
    );
    expect(ids).toEqual([]);
  });

  it("короткий ответ по-прежнему без панели самопроверки", () => {
    const short = { id: "q-short", text: "Осмос?", is_closed: false, answer_kind: "short", options: [] };
    const view = questionView({
      q: short,
      questions: [short],
      idx: 0,
      answers: { "q-short": "осмос" },
      grading: { "q-short": { is_correct: true, score: 100, grading_source: "rule_engine", answer_kind: "short" } },
      checked: { "q-short": true },
      checking: {},
      experience: "prepare",
    });
    expect(view.openKind).toBe("short");
    expect(view.selfCheck).toBe(false);
    expect(view.correct).toBe(true);
  });
});
