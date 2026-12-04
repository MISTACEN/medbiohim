import { describe, expect, it } from "vitest";

import { FLOW, PRINCIPLES, REPORT } from "../content";

/**
 * Страница про качество обещает конкретный процесс. Тест держит три вещи:
 * эталон берётся из методички, пустой ответ честнее догадки, жалоба имеет
 * понятный путь.
 */
describe("quality: содержание страницы", () => {
  it("путь вопроса заканчивается проверкой на сайте", () => {
    expect(FLOW.length).toBeGreaterThanOrEqual(4);
    expect(FLOW.map((s) => s.title.toLowerCase()).join(" ")).toContain("методичк");
    expect(FLOW[FLOW.length - 1].text.toLowerCase()).toContain("сайт");
  });

  it("правила говорят про эталон и честный пустой ответ", () => {
    const text = PRINCIPLES.map((p) => `${p.title} ${p.text}`).join(" ").toLowerCase();
    expect(text).toContain("эталон");
    expect(text).toContain("пусто");
    expect(text).toContain("догадк");
  });

  it("жалоба описана по шагам и без внутренних путей", () => {
    expect(REPORT.length).toBeGreaterThanOrEqual(3);
    const text = JSON.stringify([FLOW, PRINCIPLES, REPORT]);
    expect(text).toContain("Жалоба на ошибку");
    expect(text).not.toMatch(/docs\/|src\/|supabase\.co|workers\.dev/i);
  });
});
