import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * REVIEW54 / wave56 (UI-low):
 * 1. Прошедшие пары в TodaySummary снова приглушены (opacity-75), а текущая
 *    и будущие — нет.
 * 2. Поверхности .cl-card/.cl-panel/.cl-sunk входят в «стеклянные» темы:
 *    backdrop-filter там, где он есть, и плотный --card в @supports-фолбэке.
 */
const ROOT = join(process.cwd(), "src");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

describe("wave56 UI-low", () => {
  it("TodaySummary: opacity-75 только для isPast && !isNow", () => {
    const src = read("components/home/TodaySummary.tsx");
    expect(src).toMatch(/\$\{isPast && !isNow \? " opacity-75" : ""\}/);
  });

  it("globals.css: .cl-card/.cl-panel/.cl-sunk в стеклянных темах и в @supports-фолбэке", () => {
    const css = read("app/globals.css");
    const glass = css.match(/html\[data-theme="aurora-glass"\] :is\(\.cl-card, \.cl-panel, \.cl-sunk\),[\s\S]*?backdrop-filter: blur\(22px\) saturate\(130%\);/);
    expect(glass).not.toBeNull();
    const supportsStart = css.indexOf("@supports not (backdrop-filter: blur(1px))");
    expect(supportsStart).toBeGreaterThan(-1);
    const supportsBlock = css.slice(supportsStart, css.indexOf("}", supportsStart) + 1);
    for (const theme of ["aurora-glass", "medical-glass", "crystal-glass", "aero-glass"]) {
      expect(supportsBlock).toContain(`html[data-theme="${theme}"] :is(.cl-card, .cl-panel, .cl-sunk)`);
    }
  });
});
