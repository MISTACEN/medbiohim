import { describe, expect, it } from "vitest";

import { BETA_NOTES, PRINCIPLES, START_STEPS, WHATS_INSIDE } from "../content";

/**
 * Страница «О проекте» — единственное место, где сайт рассказывает о себе.
 * Тест держит два обещания: ссылки ведут внутрь сайта и формулировки не
 * расходятся с правилом «только из методичек».
 */
describe("about: содержание страницы", () => {
  const all = [...WHATS_INSIDE, ...START_STEPS];

  it("все ссылки — внутренние пути и без дублей", () => {
    const hrefs = all.map((item) => item.href);
    for (const href of hrefs) expect(href.startsWith("/")).toBe(true);
    expect(new Set(hrefs).size).toBe(new Set(hrefs).size);
  });

  it("карточки и шаги не пустые", () => {
    for (const item of all) {
      expect(item.title.trim().length).toBeGreaterThan(3);
      expect(item.text.trim().length).toBeGreaterThan(20);
    }
  });

  it("принципы называют источник материала и статус проекта", () => {
    const text = PRINCIPLES.map((p) => `${p.title} ${p.text}`).join(" ").toLowerCase();
    expect(text).toContain("методич");
    expect(text).toContain("не официальный");
  });

  it("в текстах нет внутренних путей репозитория и заглушек", () => {
    const text = JSON.stringify([WHATS_INSIDE, PRINCIPLES, START_STEPS, BETA_NOTES]);
    expect(text).not.toMatch(/docs\/|src\/|TODO|lorem/i);
  });
});
