import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import Colloquium, { type ColloquiumSectionCount } from "../../Colloquium";
import { getColloquiums } from "../registry";
import { entryKey, PROGRESS_KEY } from "../storage";

/**
 * Коллоквиум как встраиваемая панель единого раздела «Аттестации»: раздел
 * приходит снаружи, переключатель может рисовать оболочка, счётчики уходят
 * наружу. Самостоятельная страница (`<Colloquium />`) должна работать как
 * раньше — это проверяют соседние тесты.
 */
const sections = getColloquiums("physiology");
const cns = sections.find((section) => section.id === "cns")!;
const krov = sections.find((section) => section.id === "krov")!;

function uniqueTests(definition: (typeof sections)[number]): number {
  return new Set(definition.topicTests.flatMap((block) => block.items.map((item) => item.id))).size;
}

function jsonResponse(payload: unknown) {
  return { ok: true, json: async () => payload } as unknown as Response;
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      jsonResponse({ verdict: "pass", keyPoints: [], missed: [], hint: "" }),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Коллоквиум как панель", () => {
  it("внешний sectionId главнее внутреннего состояния", () => {
    const { rerender } = render(<Colloquium sectionId="cns" hideSectionSwitcher />);
    expect(screen.getByRole("heading", { name: cns.title })).toBeInTheDocument();

    rerender(<Colloquium sectionId="krov" hideSectionSwitcher />);
    expect(screen.getByRole("heading", { name: krov.title })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: cns.title })).not.toBeInTheDocument();
  });

  it("клик по разделу сообщает id наружу и не переключает панель сам", () => {
    const onSectionChange = vi.fn();
    render(<Colloquium sectionId="cns" onSectionChange={onSectionChange} />);

    act(() => screen.getByRole("button", { name: krov.title }).click());

    expect(onSectionChange).toHaveBeenCalledTimes(1);
    expect(onSectionChange).toHaveBeenCalledWith("krov");
    // Раздел ведёт оболочка: до её ответа показываем прежний.
    expect(screen.getByRole("heading", { name: cns.title })).toBeInTheDocument();
  });

  it("без внешнего sectionId переключатель по-прежнему работает сам", () => {
    render(<Colloquium />);

    act(() => screen.getByRole("button", { name: krov.title }).click());
    expect(screen.getByRole("heading", { name: krov.title })).toBeInTheDocument();
  });

  it("hideSectionSwitcher убирает ряд разделов, но шапка и счётчики остаются", () => {
    render(<Colloquium sectionId="cns" hideSectionSwitcher embedded />);

    expect(screen.queryByRole("navigation", { name: "Разделы курса" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: cns.title })).toBeInTheDocument();

    const legend = screen.getByRole("group", { name: "Состав раздела" });
    expect(legend.textContent).toContain(`Вопросов ${cns.questions.length}`);
    expect(legend.textContent).toContain(`Задач ${cns.tasks.length}`);
    expect(legend.textContent).toContain(`Тестов ${uniqueTests(cns)}`);
    expect(screen.getByText(/вопросы коллоквиума, не экзамена/i)).toBeInTheDocument();
  });

  it("без hideSectionSwitcher ряд разделов на месте", () => {
    render(<Colloquium sectionId="cns" />);

    const nav = screen.getByRole("navigation", { name: "Разделы курса" });
    expect(within(nav).getAllByRole("button")).toHaveLength(sections.length);
    expect(within(nav).getByRole("button", { name: cns.title })).toHaveAttribute("aria-pressed", "true");
    expect(within(nav).getByRole("button", { name: cns.title })).not.toHaveAttribute("aria-current");
  });

  it("отдаёт счётчики всех разделов один раз при монтировании", () => {
    const onCounts = vi.fn<(count: ColloquiumSectionCount) => void>();
    const { rerender } = render(<Colloquium sectionId="cns" onCounts={onCounts} />);

    expect(onCounts).toHaveBeenCalledTimes(sections.length);
    expect(onCounts).toHaveBeenCalledWith({
      id: "cns",
      title: cns.title,
      questions: cns.questions.length,
      tasks: cns.tasks.length,
      tests: uniqueTests(cns),
    });

    // Перерендер с той же inline-функцией не должен сыпать счётчиками заново.
    rerender(<Colloquium sectionId="krov" onCounts={(count) => onCounts(count)} />);
    expect(onCounts).toHaveBeenCalledTimes(sections.length);
  });

  it("смена subject пересобирает счётчики, а не копит старые", () => {
    const onCounts = vi.fn<(count: ColloquiumSectionCount) => void>();
    const { rerender } = render(<Colloquium subject="physiology" onCounts={onCounts} />);
    expect(onCounts).toHaveBeenCalledTimes(sections.length);

    rerender(<Colloquium subject="histology" onCounts={onCounts} />);
    expect(screen.getByText(/пока не опубликован/)).toBeInTheDocument();
    // У предмета без коллоквиума разделов нет — новых счётчиков не появляется.
    expect(onCounts).toHaveBeenCalledTimes(sections.length);
  });

  it("прогресс остаётся по ключам question:/task: и при внешнем разделе", () => {
    const first = cns.questions[0];
    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({ [entryKey("question", first.id)]: { verdict: "pass", attempts: 1, at: 1 } }),
    );

    render(<Colloquium sectionId="cns" hideSectionSwitcher />);

    const progress = screen.getByRole("region", { name: "Прогресс отработки" });
    expect(within(progress).getByText(new RegExp(`Отработано 1 из ${cns.questions.length}`))).toBeInTheDocument();
  });
});
