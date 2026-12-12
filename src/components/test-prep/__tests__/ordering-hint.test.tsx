import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { QuestionCard } from "@/components/test-prep/QuestionCard";
import { questionView } from "@/components/test-prep/view";

/**
 * LIVE-2026-12-12: у задания-ряда («Укажите ряд в порядке увеличения…»)
 * карточка показывала подсказку мультивыбора «В этом вопросе несколько верных
 * ответов» рядом с «Расставьте по порядку». Для ряда верна только вторая.
 */
const options = [
  { key: "1", label: "фенол" },
  { key: "2", label: "пикрит" },
  { key: "3", label: "п-нитрофенол" },
];

function renderCard(requiresOrder: boolean, isMulti: boolean) {
  const q = {
    id: "q-card",
    type: "mcq",
    text: "Укажите ряд соединений в порядке увеличения кислотности",
    options,
    requires_order: requiresOrder,
    is_closed: true,
    multi: isMulti,
  } as any;
  const page = {
    q,
    idx: 0,
    questions: [q],
    mode: "prepare",
    experience: "prepare",
    checked: {},
    answers: {},
    grading: {},
    checking: {},
    hintsUsed: {},
    answer: () => {},
    toggleOption: () => {},
    next: () => {},
    finish: () => {},
    setIdx: () => {},
    fullPass: false,
    topicAt: null,
    loading: false,
    meta: { subject: "Органическая и физическая химия" },
    subjectSlugForAi: null,
    markHintsUsed: () => {},
    retryGrading: () => {},
    selfAssess: () => {},
  } as any;
  const view = questionView({
    q,
    questions: [q],
    idx: 0,
    answers: {},
    grading: {},
    checked: {},
    checking: {},
    experience: "prepare",
  });
  render(<QuestionCard page={page} view={view} />);
  return view;
}

describe("подсказка в карточке вопроса", () => {
  it("у задания-ряда нет подсказки про несколько верных ответов", () => {
    const view = renderCard(true, false);
    expect(view.isOrdering).toBe(true);
    expect(screen.queryByText(/несколько верных ответов/)).toBeNull();
    expect(screen.getByText(/Расставьте по порядку/)).toBeTruthy();
  });

  it("настоящий мультивыбор подсказку сохраняет", () => {
    renderCard(false, true);
    expect(screen.getByText(/несколько верных ответов/)).toBeTruthy();
  });
});
