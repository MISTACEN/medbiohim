import { readFileSync } from "node:fs";
import { join } from "node:path";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CalendarDays, FileQuestion, TrendingUp } from "lucide-react";

import { SubjectTabs, type SubjectTabItem } from "@/components/subjects/SubjectTabs";
import { SubjectModeNav } from "@/components/subjects/SubjectModeNav";

/**
 * B-155: при Tab по вкладкам предмета кольца фокуса не было видно — ряд
 * прокручивается (overflow-x), и обводка от глобального :focus-visible
 * обрезалась краем скроллера; у программного фокуса (стрелки, Home/End) —
 * тоже. Здесь зафиксирован контракт:
 *   - у вкладок и кнопок режимов явное кольцо 2px + offset;
 *   - у ряда есть внутренний отступ, чтобы кольцо не срезалось;
 *   - мышиный клик кольца не рисует (нет голого `outline-none`).
 */
const NAV: SubjectTabItem[] = [
  { id: "plan", label: "План", Icon: CalendarDays },
  { id: "tests", label: "Тесты", Icon: FileQuestion },
  { id: "progress", label: "Прогресс", Icon: TrendingUp },
];

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

describe("B-155: фокус на вкладках предмета", () => {
  it("у каждой вкладки явное кольцо 2px с offset", () => {
    render(<SubjectTabs nav={NAV} active="plan" onSelect={() => {}} />);
    for (const item of NAV) {
      const tab = screen.getByRole("tab", { name: item.label });
      const cls = tab.className;
      expect(cls).toContain("focus-visible:ring-2");
      expect(cls).toContain("focus-visible:ring-offset-2");
      expect(cls).toContain("focus-visible:ring-[var(--primary)]");
      // Голый outline-none убил бы кольцо и для клавиатуры.
      expect(cls).not.toMatch(/(^|\s)outline-none(\s|$)/);
    }
  });

  it("ряд даёт кольцу место: внутренний отступ вместо обрезанной обводки", () => {
    render(<SubjectTabs nav={NAV} active="plan" onSelect={() => {}} />);
    const strip = screen.getByRole("tablist");
    expect(strip.className).toContain("overflow-x-auto");
    expect(strip.className.split(/\s+/)).toContain("p-1.5");
    // Старый pb-1 оставлял кольцо срезанным сверху и по краям: 4px мало под
    // кольцо 2px + offset 2px, поэтому у ряда 6px со всех сторон.
    expect(strip.className.split(/\s+/)).not.toContain("pb-1");
  });

  it("программный фокус действительно ставится на вкладку", () => {
    render(<SubjectTabs nav={NAV} active="plan" onSelect={() => {}} />);
    const tests = screen.getByRole("tab", { name: "Тесты" });
    tests.focus();
    expect(tests).toHaveFocus();
    expect(tests.tabIndex).toBe(-1); // roving tabindex не мешает фокусу

    fireEvent.keyDown(screen.getByRole("tab", { name: "План" }), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Тесты" })).toHaveFocus();
  });

  it("у кнопок режимов раздела то же кольцо", () => {
    render(
      <SubjectModeNav
        items={[{ id: "tests", label: "Тесты" }, { id: "practice", label: "База вопросов" }]}
        active="tests"
        onSelect={() => {}}
      />
    );
    for (const name of ["Тесты", "База вопросов"]) {
      const cls = screen.getByRole("button", { name }).className;
      expect(cls).toContain("focus-visible:ring-2");
      expect(cls).toContain("focus-visible:ring-offset-2");
    }
  });
});

describe("B-155: глобальное правило фокуса не сломано", () => {
  it("в globals.css кольцо 2px + offset, мышь его не получает", () => {
    const css = read("src/app/globals.css");
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--primary\)/);
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline-offset:\s*2px/);
    // Ни кнопки, ни вкладки не отключают обводку — иначе фокус невидим.
    expect(css).not.toMatch(/button[^{]*:focus[^{]*\{[^}]*outline:\s*none/);
    expect(css).not.toMatch(/\[role="tab"\][^{]*\{[^}]*outline:\s*none/);
  });
});
