import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { MatchingAnswer } from "@/components/test-prep/MatchingAnswer";
import { questionView } from "@/components/test-prep/view";

const q = {
  id: "q-match",
  type: "matching",
  text: "Сопоставьте пары",
  is_closed: true,
  options: [
    { key: "А", label: "Понятие 1" },
    { key: "Б", label: "Понятие 2" },
    { key: "В", label: "Понятие 3" },
  ],
  match_right: ["Значение 1", "Значение 2", "Значение 3"],
};

function viewOf(answers: Record<string, string> = {}, checking: Record<string, boolean> = {}) {
  return questionView({
    q,
    questions: [q],
    idx: 0,
    answers,
    grading: {},
    checked: {},
    checking,
    experience: "prepare",
  });
}

function pageStub(answer = vi.fn()) {
  return {
    q,
    answers: {},
    checked: {},
    experience: "prepare",
    answer,
    setAnswers: vi.fn(),
  } as any;
}

describe("MatchingAnswer", () => {
  it("renders one select for each left value and the shuffled right choices", () => {
    render(<MatchingAnswer page={pageStub()} view={viewOf()} />);

    expect(screen.getAllByRole("combobox")).toHaveLength(3);
    expect(screen.getByText("Понятие 1")).toBeInTheDocument();
    expect(screen.getAllByRole("option", { name: "Значение 2" })).toHaveLength(3);
  });

  it("keeps selections aligned and shows chosen pairs as key → text", () => {
    const setAnswers = vi.fn();
    const page = { ...pageStub(), setAnswers };
    // rerender, а не второй render: два независимых рендера оставляют в DOM две
    // панели с одним data-testid, и getByTestId справедливо падает.
    const { rerender } = render(<MatchingAnswer page={page} view={viewOf()} />);

    fireEvent.change(screen.getAllByRole("combobox")[1], { target: { value: "Значение 3" } });

    expect(setAnswers).toHaveBeenCalledTimes(1);
    const update = setAnswers.mock.calls[0][0];
    const next = update({});
    expect(JSON.parse(next[q.id])).toEqual(["", "Значение 3", ""]);
    const selected = { [q.id]: next[q.id] };
    rerender(<MatchingAnswer page={{ ...page, answers: selected }} view={viewOf(selected)} />);
    expect(screen.getByTestId("matching-selected-pairs")).toHaveTextContent("Б → Значение 3");
  });

  it("submits the ordered right values as a JSON array", () => {
    const answer = vi.fn();
    const encoded = JSON.stringify(["Значение 2", "Значение 1", ""]);
    const page = { ...pageStub(answer), answers: { [q.id]: encoded } };
    render(<MatchingAnswer page={page} view={viewOf(page.answers)} />);

    fireEvent.click(screen.getByRole("button", { name: "Проверить соответствие" }));

    expect(answer).toHaveBeenCalledWith('["Значение 2","Значение 1",""]');
  });

  it("clears every selected pair with reset", () => {
    const setAnswers = vi.fn();
    const page = { ...pageStub(), answers: { [q.id]: '["Значение 2","Значение 1",""]' }, setAnswers };
    render(<MatchingAnswer page={page} view={viewOf(page.answers)} />);

    fireEvent.click(screen.getByRole("button", { name: "Сбросить" }));

    const next = setAnswers.mock.calls[0][0]({ [q.id]: page.answers[q.id] });
    expect(JSON.parse(next[q.id])).toEqual(["", "", ""]);
  });

  it("has mobile-sized controls and no horizontal-overflow classes", () => {
    const { container } = render(<MatchingAnswer page={pageStub()} view={viewOf()} />);
    const wrapper = container.querySelector("[data-matching-answer]");
    expect(wrapper).toBeInTheDocument();
    expect(wrapper?.className).not.toMatch(/overflow-x-(auto|scroll)/);
    for (const select of screen.getAllByRole("combobox")) expect(select.className).toContain("min-h-11");
    const pairList = within(wrapper as HTMLElement).getByTestId("matching-selected-pairs");
    expect(pairList.className).not.toMatch(/whitespace-nowrap/);
  });
  it("в попытке без пометки side левыми остаются только строки, которых нет в match_right", () => {
    // Сервер в подготовке отдаёт варианты без `side`, а правые значения — в
    // `match_right`. Раньше левыми считались все 7 строк, и студент видел
    // «карбиламинная проба, глицерин, ацетон…» вместо двух проб (11.12).
    const attempt = {
      id: "q-attempt",
      type: "matching",
      text: "Качественная реакция → Исследуемое вещество",
      is_closed: true,
      options: [
        { key: "1", label: "карбиламинная проба" },
        { key: "2", label: "иодоформная проба" },
        { key: "А", label: "глицерин" },
        { key: "Б", label: "фенол" },
        { key: "В", label: "ацетон" },
        { key: "Г", label: "анилин" },
        { key: "Д", label: "метанол" },
      ],
      match_right: ["глицерин", "фенол", "ацетон", "анилин", "метанол"],
    };
    const view = questionView({
      q: attempt, questions: [attempt], idx: 0, answers: {}, grading: {},
      checked: {}, checking: {}, experience: "prepare",
    });
    expect(view.options.map((option: any) => String(option?.label ?? option))).toEqual([
      "карбиламинная проба",
      "иодоформная проба",
    ]);
    expect(view.matchRights).toHaveLength(5);
  });
});
