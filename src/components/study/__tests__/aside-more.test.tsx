import { readFileSync } from "node:fs";
import { join } from "node:path";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AsideMore } from "@/components/study/AsideMore";

/**
 * У-109 (T-07): на телефоне второстепенные блоки правой колонки `/study`
 * уходят в «Ещё», главные остаются на виду; на широком экране всё как раньше.
 */

const pageSource = readFileSync(join(process.cwd(), "src", "app", "study", "page.tsx"), "utf8");

describe("AsideMore", () => {
  it("главные блоки видны сразу, а второстепенные лежат в скрытой панели", () => {
    render(
      <AsideMore
        primary={<p>Слабые темы</p>}
        secondary={<p>Серия дней</p>}
      />,
    );

    expect(screen.getByText("Слабые темы")).toBeInTheDocument();
    // Второстепенный блок в DOM есть (его видно на десктопе), но на мобильном
    // панель скрыта классом hidden до нажатия «Ещё».
    const panel = screen.getByText("Серия дней").parentElement;
    expect(panel).not.toBeNull();
    expect(panel?.className).toContain("hidden");
    expect(panel?.className).toContain("lg:block");
  });

  it("кнопка «Ещё» раскрывает и сворачивает панель, aria-expanded честный", () => {
    render(<AsideMore primary={<p>Слабые темы</p>} secondary={<p>Серия дней</p>} />);

    const button = screen.getByRole("button", { name: /Ещё: серия, карточка дня, квесты, значки/ });
    expect(button).toHaveAttribute("aria-expanded", "false");
    const panelId = button.getAttribute("aria-controls");
    expect(panelId).toBeTruthy();
    expect(document.getElementById(panelId as string)).toBe(screen.getByText("Серия дней").parentElement);

    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Серия дней").parentElement?.className).not.toContain("hidden");
    expect(screen.getByText("Серия дней").parentElement?.className).toContain("space-y-5");
    expect(button).toHaveTextContent("Свернуть");

    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Серия дней").parentElement?.className).toContain("hidden");
  });

  it("на десктопе кнопка скрыта: панель открывается без клика", () => {
    render(<AsideMore primary={<p>Слабые темы</p>} secondary={<p>Серия дней</p>} />);
    const button = screen.getByRole("button", { name: /Ещё/ });
    expect(button.className).toContain("lg:hidden");
    // Панель видна на lg и без нажатия — этим и держится десктопная раскладка.
    expect(screen.getByText("Серия дней").parentElement?.className).toContain("lg:block");
  });

  it("страница отдаёт в «Ещё» ровно серию, карточку дня, квесты и значки", () => {
    const primaryStart = pageSource.indexOf("primary={");
    const secondaryStart = pageSource.indexOf("secondary={");
    expect(primaryStart).toBeGreaterThan(0);
    expect(secondaryStart).toBeGreaterThan(primaryStart);
    const primaryBlock = pageSource.slice(primaryStart, secondaryStart);
    const secondaryBlock = pageSource.slice(secondaryStart, secondaryStart + 1200);

    for (const name of ["PresenceBadge", "WeakTopics", "SrsDueCard", "LeagueCard", "RecentActivity"]) {
      expect(primaryBlock, `в primary должен остаться ${name}`).toContain(name);
    }
    for (const name of ["StreakHeatmap", "DailyCard", "DailyQuests", "BadgeCollection"]) {
      expect(secondaryBlock, `в «Ещё» должен уйти ${name}`).toContain(name);
    }
    // Ни один второстепенный блок не остался в primary.
    for (const name of ["StreakHeatmap", "DailyQuests", "BadgeCollection"]) {
      expect(primaryBlock, `${name} не должен остаться в primary`).not.toContain(name);
    }
  });
});
