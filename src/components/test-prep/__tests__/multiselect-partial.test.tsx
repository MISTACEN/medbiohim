import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { ChoiceAnswer } from "@/components/test-prep/ChoiceAnswer";
import { questionView } from "@/components/test-prep/view";

/**
 * B-030: мультивыбор при частичной ошибке красил ВСЕ выбранные варианты как
 * «неверно». Верный выбор среди них выглядел ошибкой, и студент не понимал,
 * что именно потерял: «неверно» ставится только выбранному мимо эталона, а
 * частичное совпадение — отдельное жёлтое состояние (`partial`).
 *
 * Проверяются оба уровня: расчёт `questionView` (сервер отдал score 0.5 →
 * partial, score 0 → не partial) и разметка `ChoiceAnswer` (состояние
 * `partial` вместо `wrong`).
 */
const options = [
  { key: "1", label: "Первый" },
  { key: "2", label: "Второй" },
  { key: "3", label: "Третий" },
];
const q = {
  id: "q-1",
  type: "mcq",
  text: "Выберите все верные",
  options,
  is_closed: true,
};

function viewOf(serverGrading: Record<string, unknown>) {
  return questionView({
    q,
    questions: [q],
    idx: 0,
    answers: { "q-1": JSON.stringify(["1", "2"]) },
    grading: { "q-1": serverGrading },
    checked: { "q-1": true },
    checking: {},
    experience: "prepare" as const,
  });
}

describe("B-030: мультивыбор при частичной ошибке", () => {
  it("score 0.5 — частичное совпадение, а не «всё неверно»", () => {
    const view = viewOf({ is_correct: false, score: 0.5, correct_keys: ["1", "3"] });
    expect(view.partial).toBe(true);
    expect(view.correct).toBe(false);
  });

  it("score 0 — полная ошибка, частичного состояния нет", () => {
    const view = viewOf({ is_correct: false, score: 0, correct_keys: ["3"] });
    expect(view.partial).toBe(false);
  });

  it("выбранный мимо эталона красится «частично», верный — «эталоном»", () => {
    const view = viewOf({ is_correct: false, score: 0.5, correct_keys: ["1", "3"] });
    const page = {
      q,
      checked: { "q-1": true },
      experience: "prepare",
      answer: () => {},
      toggleOption: () => {},
    } as any;
    render(<ChoiceAnswer page={page} view={view} />);

    const wrongPick = screen.getByText("Второй").closest("label");
    expect(wrongPick?.className).toContain("--status-warn-border");
    expect(wrongPick?.className).not.toContain("--status-critical-border");

    const rightPick = screen.getByText("Первый").closest("label");
    expect(rightPick?.className).toContain("--status-ok-border");
  });
});
