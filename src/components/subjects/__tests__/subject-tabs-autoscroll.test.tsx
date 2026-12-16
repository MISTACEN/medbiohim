import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CalendarDays, FileQuestion, TrendingUp } from "lucide-react";

import { SubjectTabs, type SubjectTabItem } from "@/components/subjects/SubjectTabs";

/**
 * У-113: активная вкладка ряда на 390 px оставалась за краем экрана, а у
 * правого края не было подсказки о прокрутке. Контракт: при смене активной
 * вкладки ряд сам подкручивает её в видимую область, а градиент-подсказка
 * у правого края строится только на CSS-переменных темы.
 */
const LONG: SubjectTabItem[] = [
  { id: "plan", label: "План", Icon: CalendarDays },
  { id: "lessons", label: "Занятия", Icon: CalendarDays },
  { id: "tests", label: "Тесты", Icon: FileQuestion },
  { id: "materials", label: "Материалы", Icon: FileQuestion },
  { id: "practice", label: "Практика", Icon: FileQuestion },
  { id: "portal", label: "Портал", Icon: FileQuestion },
  { id: "attestations", label: "Экзамен · Аттестации", Icon: FileQuestion },
  { id: "progress", label: "Прогресс", Icon: TrendingUp },
];

describe("У-113: автопрокрутка активной вкладки и градиент-подсказка", () => {
  it("активная вкладка прокручивается в видимую область ряда", () => {
    const { rerender } = render(<SubjectTabs nav={LONG} active="plan" onSelect={() => {}} />);
    const strip = screen.getByRole("tablist");
    Object.defineProperty(strip, "clientWidth", { value: 343, configurable: true });

    const progress = screen.getByRole("tab", { name: "Прогресс" });
    Object.defineProperty(progress, "offsetLeft", { value: 700, configurable: true });
    Object.defineProperty(progress, "clientWidth", { value: 120, configurable: true });

    rerender(<SubjectTabs nav={LONG} active="progress" onSelect={() => {}} />);

    // centered = 700 - (343 - 120) / 2 = 588.5
    expect(strip.scrollLeft).toBeGreaterThan(0);
    expect(strip.scrollLeft).toBeCloseTo(588.5, 0);
  });

  it("у правого края появляется градиент только из CSS-переменных", () => {
    render(<SubjectTabs nav={LONG} active="plan" onSelect={() => {}} />);
    const strip = screen.getByRole("tablist");
    Object.defineProperty(strip, "scrollWidth", { value: 891, configurable: true });
    Object.defineProperty(strip, "clientWidth", { value: 343, configurable: true });
    Object.defineProperty(strip, "scrollLeft", { value: 0, configurable: true, writable: true });
    fireEvent.scroll(strip);

    const shadow = document.querySelector('[data-scroll-shadow="right"]');
    expect(shadow).toBeTruthy();
    const cls = shadow!.className;
    expect(cls).toContain("var(--background)");
    expect(cls).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(cls).not.toMatch(/\brgba?\(/);
    expect(cls).not.toMatch(/\b(?:from|via|to)-(?:white|black|slate|gray|indigo)-\d/);
  });
});
