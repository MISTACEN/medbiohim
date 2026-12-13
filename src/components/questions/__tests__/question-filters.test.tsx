import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";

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

describe("TopicFilter: поиск и недавние", () => {
  const many = [
    {
      id: "m1",
      title: "Модуль 1",
      topics: [
        { id: "t1", title: "Кровь", count: 79, solved: 0 },
        { id: "t2", title: "Эпителий", count: 20, solved: 0 },
        { id: "t3", title: "Кроветворение", count: 12, solved: 0 },
      ],
    },
    { id: "m2", title: "Модуль 2", topics: [{ id: "t4", title: "Нервная ткань", count: 8, solved: 0 }] },
  ];

  function setupRound() {
    localStorage.clear();
    const onChange = vi.fn();
    render(<TopicFilter groups={many} value="" onChange={onChange} onPractice={() => {}} />);
    return { onChange };
  }

  it("поиск сужает список тем до совпадений", () => {
    setupRound();
    const select = screen.getByLabelText("Фильтр по теме") as HTMLSelectElement;
    expect(select.querySelectorAll("option").length).toBe(5); // «Все темы» + 4 темы

    fireEvent.change(screen.getByLabelText("Поиск по темам"), { target: { value: "кров" } });
    const narrowed = screen.getByLabelText("Фильтр по теме") as HTMLSelectElement;
    const titles = [...narrowed.querySelectorAll("option")].map((option) => option.textContent || "");
    expect(titles.some((text) => text.includes("Кровь"))).toBe(true);
    expect(titles.some((text) => text.includes("Кроветворение"))).toBe(true);
    expect(titles.some((text) => text.includes("Эпителий"))).toBe(false);
  });

  it("выбранная тема попадает в «недавние» и переживает повторный выбор", () => {
    const { onChange } = setupRound();
    const select = screen.getByLabelText("Фильтр по теме");
    fireEvent.change(select, { target: { value: "t2" } });
    expect(onChange).toHaveBeenCalledWith("t2");

    const recentBlock = screen.getByLabelText("Недавние темы");
    expect(within(recentBlock).getByText("Эпителий")).toBeTruthy();
    const stored = JSON.parse(localStorage.getItem("mbh:recent-topics") || "[]");
    expect(stored[0]).toEqual({ id: "t2", title: "Эпителий" });
  });
});

describe("TopicFilter: «Продолжить»", () => {
  const groups = [
    { id: "m1", title: "Модуль 1", topics: [{ id: "t9", title: "Кровь", count: 10, solved: 1 }] },
  ];

  it("кнопка возвращает в последнюю тренировку темы", () => {
    localStorage.clear();
    localStorage.setItem(
      "mbh:practice-resume",
      JSON.stringify({ topicId: "t9", topicTitle: "Кровь", size: 10, at: Date.now() }),
    );
    const onChange = vi.fn();
    const onPractice = vi.fn();
    render(<TopicFilter groups={groups} value="" onChange={onChange} onPractice={onPractice} />);

    const resume = screen.getByTestId("practice-resume");
    fireEvent.click(resume);
    expect(onChange).toHaveBeenCalledWith("t9");
    expect(onPractice).toHaveBeenCalledWith("t9");
  });

  it("старая запись (неделя) не предлагается", () => {
    localStorage.clear();
    localStorage.setItem(
      "mbh:practice-resume",
      JSON.stringify({ topicId: "t9", topicTitle: "Кровь", size: 10, at: Date.now() - 8 * 864e5 }),
    );
    render(<TopicFilter groups={groups} value="" onChange={() => {}} onPractice={() => {}} />);
    expect(screen.queryByTestId("practice-resume")).toBeNull();
  });
});
