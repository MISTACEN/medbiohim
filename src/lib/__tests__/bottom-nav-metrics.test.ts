import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  BOTTOM_NAV_BASE_HEIGHT,
  BOTTOM_NAV_GAP,
  BOTTOM_NAV_MIN_SAFE_AREA,
  bottomNavClearance,
  bottomNavHeight,
  bottomNavTop,
  contentBottomLimit,
  isCoveredByNav,
  stickyCtaRect,
} from "@/lib/bottomNav";

/**
 * B-124 / B-227: нижнее меню фиксировано у низа экрана, и кнопка, попавшая в
 * его полосу, визуально на месте, а тап уходит в навигацию.
 *
 * jsdom не считает layout (getBoundingClientRect возвращает нули, env() равен
 * нулю), поэтому проверяем арифметику: реальные числа из CSS/разметки
 * подставляем в позиции и сравниваем с зафиксированными в реестре багов.
 * Живую геометрию (390x844, elementFromPoint) тест не подменяет.
 */
const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

const globals = read("src/app/globals.css");
const shell = read("src/components/layout/AppShell.tsx");

/** Высота меню из CSS — та же формула, что в MobileNav. */
function cssNavHeight(safeArea: number): number {
  const match = globals.match(/--bottom-nav-height:\s*calc\((\d+)px\s*\+\s*max\((\d+)px,\s*env\(safe-area-inset-bottom\)\)\)/);
  if (!match) throw new Error("В globals.css нет --bottom-nav-height");
  return Number(match[1]) + Math.max(Number(match[2]), safeArea);
}

describe("B-227: кнопка «Сгенерировать билет» в покое", () => {
  // Реестр: телефон 390x844, кнопка top=812, меню занимает низ экрана.
  const VIEWPORT = 844;

  it("числа TS и CSS совпадают — одна формула на проект", () => {
    for (const safeArea of [0, 8, 21, 34]) {
      expect(cssNavHeight(safeArea)).toBe(bottomNavHeight(safeArea));
    }
    expect(BOTTOM_NAV_BASE_HEIGHT).toBe(62);
    expect(BOTTOM_NAV_MIN_SAFE_AREA).toBe(8);
    expect(BOTTOM_NAV_GAP).toBe(8);
  });

  it("зафиксированная позиция из реестра действительно перекрыта меню", () => {
    // 62 + max(8, 0) = 70 -> меню начинается с 774.
    expect(bottomNavTop(VIEWPORT)).toBe(774);
    expect(isCoveredByNav({ top: 812, bottom: VIEWPORT }, VIEWPORT)).toBe(true);
  });

  it("липкий ряд стоит НАД меню, с просветом 8px", () => {
    const cta = stickyCtaRect(44, VIEWPORT);
    expect(cta.bottom).toBe(VIEWPORT - bottomNavClearance(0)); // 766
    expect(cta.bottom).toBe(contentBottomLimit(VIEWPORT));
    expect(isCoveredByNav(cta, VIEWPORT)).toBe(false);
    expect(bottomNavTop(VIEWPORT) - cta.bottom).toBe(BOTTOM_NAV_GAP);
  });

  it("контент в конце прокрутки тоже не уходит под меню", () => {
    // pb у <main> = --bottom-nav-safe + 24px; последняя кнопка кончается выше.
    expect(shell).toContain("pb-[calc(var(--bottom-nav-safe)+24px)]");
    for (const safeArea of [0, 21, 34]) {
      const padding = bottomNavClearance(safeArea) + 24;
      const lastButtonBottom = VIEWPORT - padding;
      expect(isCoveredByNav({ top: lastButtonBottom - 44, bottom: lastButtonBottom }, VIEWPORT, safeArea)).toBe(false);
    }
  });

  it("высота меню считается с «домашней полосой» iPhone", () => {
    expect(bottomNavHeight(34)).toBe(96);
    expect(bottomNavTop(844, 34)).toBe(748);
    // Кнопка 812.. внутри полосы и на iPhone — тоже перекрыта.
    expect(isCoveredByNav({ top: 748, bottom: 812 }, 844, 34)).toBe(true);
  });
});

describe("B-124: единый учёт меню в CSS", () => {
  it("объявляет высоту и безопасную полосу одной парой переменных", () => {
    expect(globals).toContain("--bottom-nav-height: calc(62px + max(8px, env(safe-area-inset-bottom)))");
    expect(globals).toContain("--bottom-nav-safe: calc(var(--bottom-nav-height) + 8px)");
  });

  it("якоря и scrollIntoView не ставят элемент под меню", () => {
    expect(globals).toMatch(/scroll-padding-bottom:\s*var\(--bottom-nav-safe\)/);
    expect(globals).toMatch(/scroll-margin-bottom:\s*var\(--bottom-nav-safe\)/);
  });

  it("липкий ряд кнопок отсчитывается от той же переменной", () => {
    expect(globals).toMatch(/\.cta-above-nav\s*\{[^}]*position:\s*sticky/);
    expect(globals).toMatch(/\.cta-above-nav\s*\{[^}]*bottom:\s*var\(--bottom-nav-safe\)/);
    // Ниже меню (z-50), выше контента карточки.
    expect(globals).toMatch(/\.cta-above-nav\s*\{[^}]*z-index:\s*40/);
  });

  it("страница попытки и подготовки держит свой безопасный отступ", () => {
    const css = read("src/components/test-prep/attempt-safe-area.module.css");
    expect(css).toContain("--bottom-nav-height: calc(62px + max(8px, env(safe-area-inset-bottom)))");
    expect(css).toContain("scroll-margin-bottom: var(--bottom-nav-safe)");
    const runner = read("src/components/test-prep/AttemptRunner.tsx");
    expect(runner).toContain("styles.attemptPage");
    expect(runner).toContain('data-attempt-page="safe"');
  });
});

describe("B-227: разметка кнопки генерации билета", () => {
  it("кнопка стоит в липком ряду, а не в потоке карточки", () => {
    const gen = read("src/components/subjects/TicketGenerator.tsx");
    expect(gen).toContain('className="cta-above-nav md:col-span-4"');
    expect(gen).toContain('data-cta-bar="sticky"');
    expect(gen).toContain("Сгенерировать билет");
  });
});
