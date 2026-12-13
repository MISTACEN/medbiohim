import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import { TopicFilter } from "@/components/questions/QuestionFilters";

/**
 * Ф9-04: полоска mastery у выбранной темы.
 *
 * Гейт важен, потому что считать «решено» легко неверно: `solved === null`
 * означает «посчитать не смогли» (ошибка RPC), и тогда полоски быть не должно —
 * иначе студент видит «0 из 128» там, где просто не ответил сервер.
 */
const groups = [
  {
    id: "m1",
    title: "Модуль 1",
    topics: [
      { id: "t1", title: "Кровь", count: 79, solved: 42 },
      { id: "t2", title: "Эпителий", count: 20, solved: null },
      { id: "t3", title: "Пустая", count: 0, solved: 0 },
    ],
  },
];

function renderFilter(value: string) {
  const onChange = vi.fn();
  render(<TopicFilter groups={groups} value={value} onChange={onChange} onPractice={() => {}} />);
  return { onChange };
}

describe("TopicFilter: полоска mastery", () => {
  it("показывает «42 из 79» и считает долю", () => {
    renderFilter("t1");
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-label")).toBe("Решено 42 из 79");
    expect(bar.getAttribute("aria-valuenow")).toBe("42");
    expect(bar.getAttribute("aria-valuemax")).toBe("79");
    expect(screen.getByText("42 из 79")).toBeTruthy();
    const fill = bar.firstElementChild as HTMLElement;
    expect(fill.style.width).toBe("53%");
  });

  it("молчит, когда счётчик не посчитан (solved === null)", () => {
    renderFilter("t2");
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("молчит у пустой темы — иначе «0 из 0» читается как поломка", () => {
    renderFilter("t3");
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("не рисует полоску, пока тема не выбрана", () => {
    renderFilter("");
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("выбор темы отдаётся наружу", () => {
    const { onChange } = renderFilter("");
    fireEvent.change(screen.getByLabelText("Фильтр по теме"), { target: { value: "t1" } });
    expect(onChange).toHaveBeenCalledWith("t1");
  });
});
