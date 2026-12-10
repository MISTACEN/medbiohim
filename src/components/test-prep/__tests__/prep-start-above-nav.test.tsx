import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Экран запуска подготовки («Органическая химия · 3.8 · Альдегиды и кетоны»).
 *
 * Замер на телефоне 390×844 показал дефект: липкий ряд с «Начать · 10» стоял
 * `fixed bottom-0 z-20`, а нижнее меню — `fixed bottom-0 z-50` высотой 71 px.
 * Кнопка лежала в 792–836, меню занимало 773–844: `elementFromPoint` в её центре
 * возвращал кнопку меню, то есть запустить тест с телефона было нельзя без
 * изменения масштаба.
 */
const SRC = join(process.cwd(), "src/components/test-prep/PreparationModePicker.tsx");
const TRAINERS = join(process.cwd(), "src/components/trainers/TrainerCardPicker.tsx");

describe("PreparationModePicker: кнопка запуска не уезжает под меню", () => {
  const source = readFileSync(SRC, "utf8");

  it("липкий ряд стоит над нижним меню, а не в самом низу", () => {
    expect(source).toContain("bottom-[var(--bottom-nav-safe)]");
    expect(source).not.toMatch(/fixed[^"\n]*bottom-0[^"\n]*z-20/);
  });

  it("ряд выше меню по z-index (меню — z-50)", () => {
    expect(source).toMatch(/bottom-\[var\(--bottom-nav-safe\)\][^"\n]*z-40/);
  });

  it("на десктопе ряд возвращается в поток, а не висит поверх", () => {
    expect(source).toContain("sm:static");
  });

  it("контент резервирует место под липкий ряд", () => {
    expect(source).toContain("pb-28");
  });

  it("кнопка запуска — не ниже 44 px", () => {
    expect(source).toContain("min-h-11");
  });
});

describe("TrainerCardPicker: та же панель запуска, тот же дефект", () => {
  const trainers = readFileSync(TRAINERS, "utf8");

  it("ряд запуска стоит над нижним меню", () => {
    expect(trainers).toContain("bottom-[var(--bottom-nav-safe)] z-40");
    expect(trainers).not.toContain("fixed inset-x-0 bottom-0 z-10");
  });

  it("«Все подряд» и «Начать» — не ниже 44 px", () => {
    expect(trainers.match(/min-h-11/g)?.length).toBeGreaterThanOrEqual(2);
  });
});
