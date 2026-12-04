import { describe, expect, it } from "vitest";

import { DONE, IN_PROGRESS, LIMITS } from "../content";

/**
 * Статус — единственная страница, где сайт говорит «это ещё не готово».
 * Тест следит, чтобы незакрытые пункты не растворились и числа остались.
 */
describe("status: содержание страницы", () => {
  it("в работе перечислены конкретные дыры с числами", () => {
    const text = IN_PROGRESS.map((i) => `${i.title} ${i.text}`).join(" ");
    expect(text).toMatch(/47/);
    expect(text).toMatch(/24/);
    expect(IN_PROGRESS.length).toBeGreaterThanOrEqual(2);
  });

  it("готовое не выдаёт себя за всё остальное", () => {
    expect(DONE.length).toBeGreaterThanOrEqual(3);
    for (const item of DONE) expect(item.text.trim().length).toBeGreaterThan(25);
  });

  it("ограничения честные и без «скоро»", () => {
    const text = LIMITS.join(" ").toLowerCase();
    expect(text).toContain("iphone");
    expect(text).toContain("скан");
    expect(text).not.toMatch(/скоро|в ближайшее время|coming soon/);
  });
});
