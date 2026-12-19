import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { CalendarDays, FileQuestion, TrendingUp } from "lucide-react";

import { SUBJECT_PANEL_ID, SubjectTabs, subjectTabId, type SubjectTabItem } from "@/components/subjects/SubjectTabs";
import { SubjectModeNav } from "@/components/subjects/SubjectModeNav";
import { nextTabIndex, tabScrollEdges, tabScrollOverflows } from "@/components/subjects/tab-nav";
import type { GroupId, TabId } from "@/components/subjects/tabs-config";

/**
 * B-157/B-165/B-229: у страницы предмета было четыре уровня вкладок подряд, ряд
 * не переключался стрелками, а панель не была связана с вкладками aria.
 * Гейт держит контракт: один tablist, roving tabindex, aria-selected/controls,
 * tabpanel с aria-labelledby и переключение ←/→/Home/End.
 */
const NAV: SubjectTabItem[] = [
  { id: "plan", label: "План", Icon: CalendarDays },
  { id: "tests", label: "Тесты", Icon: FileQuestion },
  { id: "progress", label: "Прогресс", Icon: TrendingUp },
];

function Harness({ initial = "plan" as GroupId }: { initial?: GroupId }) {
  const [active, setActive] = useState<GroupId>(initial);
  return (
    <>
      <SubjectTabs nav={NAV} active={active} onSelect={setActive} />
      <div id={SUBJECT_PANEL_ID} role="tabpanel" aria-labelledby={subjectTabId(active)} tabIndex={0} />
    </>
  );
}

const tab = (name: string) => screen.getByRole("tab", { name });

describe("ряд вкладок страницы предмета", () => {
  it("на странице один tablist, вкладки доступны по роли и имени", () => {
    render(<Harness />);
    expect(screen.getAllByRole("tablist")).toHaveLength(1);
    expect(screen.getByRole("tablist", { name: "Разделы предмета" })).toBeInTheDocument();
    expect(screen.getAllByRole("tab")).toHaveLength(NAV.length);
    expect(tab("План")).toHaveAttribute("aria-selected", "true");
    expect(tab("Тесты")).toHaveAttribute("aria-selected", "false");
  });

  it("в табуляции участвует только активная вкладка", () => {
    render(<Harness initial="tests" />);
    expect(tab("Тесты")).toHaveAttribute("tabindex", "0");
    expect(tab("План")).toHaveAttribute("tabindex", "-1");
    expect(tab("Прогресс")).toHaveAttribute("tabindex", "-1");
  });

  it("aria-controls ведёт на панель, панель называет активную вкладку", () => {
    render(<Harness initial="progress" />);
    for (const item of NAV) {
      expect(tab(item.label)).toHaveAttribute("aria-controls", SUBJECT_PANEL_ID);
    }
    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveAttribute("id", SUBJECT_PANEL_ID);
    expect(panel).toHaveAttribute("aria-labelledby", subjectTabId("progress"));
    expect(document.getElementById(subjectTabId("progress"))).toBe(tab("Прогресс"));
  });

  it("ArrowRight/ArrowLeft переключают вкладку по кругу и уводят фокус", () => {
    render(<Harness />);
    fireEvent.keyDown(tab("План"), { key: "ArrowRight" });
    expect(tab("Тесты")).toHaveAttribute("aria-selected", "true");
    expect(tab("Тесты")).toHaveFocus();
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", subjectTabId("tests"));

    fireEvent.keyDown(tab("Тесты"), { key: "ArrowLeft" });
    expect(tab("План")).toHaveAttribute("aria-selected", "true");

    // с первой вкладки ArrowLeft уходит на последнюю
    fireEvent.keyDown(tab("План"), { key: "ArrowLeft" });
    expect(tab("Прогресс")).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(tab("Прогресс"), { key: "ArrowRight" });
    expect(tab("План")).toHaveAttribute("aria-selected", "true");
  });

  it("Home и End прыгают на края ряда", () => {
    render(<Harness initial="tests" />);
    fireEvent.keyDown(tab("Тесты"), { key: "End" });
    expect(tab("Прогресс")).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(tab("Прогресс"), { key: "Home" });
    expect(tab("План")).toHaveAttribute("aria-selected", "true");
  });

  it("посторонние клавиши не перехватываются", () => {
    render(<Harness />);
    fireEvent.keyDown(tab("План"), { key: "Tab" });
    fireEvent.keyDown(tab("План"), { key: "Enter" });
    expect(tab("План")).toHaveAttribute("aria-selected", "true");
  });
});

describe("клавиатурная арифметика ряда", () => {
  it("стрелки ходят по кругу, Home/End — на края", () => {
    expect(nextTabIndex(0, "ArrowRight", 4)).toBe(1);
    expect(nextTabIndex(3, "ArrowRight", 4)).toBe(0);
    expect(nextTabIndex(0, "ArrowLeft", 4)).toBe(3);
    expect(nextTabIndex(2, "Home", 4)).toBe(0);
    expect(nextTabIndex(1, "End", 4)).toBe(3);
    expect(nextTabIndex(1, "Tab", 4)).toBeNull();
    expect(nextTabIndex(1, "ArrowRight", 0)).toBeNull();
  });
});

describe("индикатор прокрутки ряда вкладок", () => {
  it("края считаются по геометрии, без дрожания субпикселей", () => {
    expect(tabScrollEdges({ scrollLeft: 0, scrollWidth: 891, clientWidth: 358 })).toEqual({ left: false, right: true });
    expect(tabScrollEdges({ scrollLeft: 533, scrollWidth: 891, clientWidth: 358 })).toEqual({ left: true, right: false });
    expect(tabScrollEdges({ scrollLeft: 200, scrollWidth: 891, clientWidth: 358 })).toEqual({ left: true, right: true });
    // ряд помещается целиком — подсказок нет
    expect(tabScrollEdges({ scrollLeft: 0, scrollWidth: 358, clientWidth: 358 })).toEqual({ left: false, right: false });
    expect(tabScrollOverflows({ scrollWidth: 358, clientWidth: 358 })).toBe(false);
    expect(tabScrollOverflows({ scrollWidth: 891, clientWidth: 358 })).toBe(true);
  });

  it("градиент появляется у того края, где ряд продолжается", () => {
    render(<Harness />);
    const strip = screen.getByRole("tablist");
    Object.defineProperty(strip, "scrollWidth", { value: 891, configurable: true });
    Object.defineProperty(strip, "clientWidth", { value: 358, configurable: true });

    Object.defineProperty(strip, "scrollLeft", { value: 0, configurable: true });
    fireEvent.scroll(strip);
    expect(strip).toHaveAttribute("data-overflows", "true");
    expect(strip).toHaveAttribute("data-edge-right", "true");
    expect(strip).toHaveAttribute("data-edge-left", "false");
    expect(document.querySelector('[data-scroll-shadow="right"]')).toBeTruthy();
    expect(document.querySelector('[data-scroll-shadow="left"]')).toBeNull();

    Object.defineProperty(strip, "scrollLeft", { value: 533, configurable: true });
    fireEvent.scroll(strip);
    expect(strip).toHaveAttribute("data-edge-left", "true");
    expect(strip).toHaveAttribute("data-edge-right", "false");
    expect(document.querySelector('[data-scroll-shadow="left"]')).toBeTruthy();
    expect(document.querySelector('[data-scroll-shadow="right"]')).toBeNull();
  });
});

describe("режимы раздела живут внутри панели", () => {
  const MODES: { id: TabId; label: string }[] = [
    { id: "tests", label: "Тесты" },
    { id: "practice", label: "База вопросов" },
  ];

  it("это группа кнопок с aria-pressed, а не второй tablist", () => {
    render(<SubjectModeNav items={MODES} active="tests" onSelect={() => {}} />);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("group", { name: "Режим раздела" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Тесты" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "База вопросов" })).toHaveAttribute("aria-pressed", "false");
  });

  it("режим переключается кликом", () => {
    function Modes() {
      const [active, setActive] = useState<TabId>("tests");
      return <SubjectModeNav items={MODES} active={active} onSelect={setActive} />;
    }
    render(<Modes />);
    fireEvent.click(screen.getByRole("button", { name: "База вопросов" }));
    expect(screen.getByRole("button", { name: "База вопросов" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Тесты" })).toHaveAttribute("aria-pressed", "false");
  });

  it("единственный режим не рисует лишнюю строку", () => {
    const { container } = render(<SubjectModeNav items={MODES.slice(0, 1)} active="tests" onSelect={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("шапка и страница предмета держат контракт", () => {
  // vitest запускается из корня проекта
  const root = process.cwd();
  const header = readFileSync(path.join(root, "src/components/subjects/SubjectHeader.tsx"), "utf8");
  const page = readFileSync(path.join(root, "src/app/subjects/[id]/page.tsx"), "utf8");

  it("в шапке ровно один ряд вкладок и нет второй строки режимов", () => {
    expect(header).toContain("<SubjectTabs");
    expect(header).not.toContain('"Режимы раздела"');
    expect(header.match(/role="tablist"/g) ?? []).toHaveLength(0);
  });

  it("панель связана с вкладками и якорь секции не уезжает под шапку", () => {
    expect(page).toContain("role=\"tabpanel\"");
    expect(page).toContain("SUBJECT_PANEL_ID");
    expect(page).toContain("subjectTabId(page.group)");
    expect(page).toContain("id={page.tab}");
    expect(page).toContain("scroll-mt-24");
  });
});

describe("У-279: пустые разделы не кликабельны", () => {
  const DISABLED_NAV: SubjectTabItem[] = [
    { id: "plan", label: "План", Icon: CalendarDays },
    { id: "tests", label: "Тесты", Icon: FileQuestion, disabled: true },
    { id: "progress", label: "Прогресс", Icon: TrendingUp },
  ];

  function DisabledHarness() {
    const [active, setActive] = useState<GroupId>("plan");
    return <SubjectTabs nav={DISABLED_NAV} active={active} onSelect={setActive} />;
  }

  it("пустой раздел: disabled, aria-disabled, tabindex -1, не открывается", () => {
    render(<DisabledHarness />);
    const disabled = screen.getByRole("tab", { name: "Тесты" });
    expect(disabled).toBeDisabled();
    expect(disabled).toHaveAttribute("aria-disabled", "true");
    expect(disabled).toHaveAttribute("tabindex", "-1");
    expect(disabled).toHaveAttribute("aria-selected", "false");

    fireEvent.click(disabled);
    // Клик ничего не открывает: План остаётся активным.
    expect(screen.getByRole("tab", { name: "План" })).toHaveAttribute("aria-selected", "true");
    expect(disabled).toHaveAttribute("aria-selected", "false");
  });

  it("стрелки пропускают пустой раздел и уводят фокус", () => {
    render(<DisabledHarness />);
    fireEvent.keyDown(screen.getByRole("tab", { name: "План" }), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Прогресс" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Прогресс" })).toHaveFocus();

    fireEvent.keyDown(screen.getByRole("tab", { name: "Прогресс" }), { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: "План" })).toHaveAttribute("aria-selected", "true");
  });

  it("активный пустой раздел не занимает tabindex 0", () => {
    // Тесты выбраны, но они пустые: ни одна вкладка не получает tabIndex 0
    // (в roving tabindex активная-но-пустая не должна становиться целью Tab).
    render(
      <SubjectTabs
        nav={DISABLED_NAV}
        active="tests"
        onSelect={() => {}}
      />,
    );
    expect(screen.getByRole("tab", { name: "Тесты" })).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("tab", { name: "План" })).toHaveAttribute("tabindex", "-1");
  });
});
