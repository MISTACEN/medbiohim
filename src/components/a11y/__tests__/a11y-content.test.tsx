import { describe, expect, it } from "vitest";

import { CHECKS, FIXED, REPORT } from "../content";

/**
 * Публичная страница про доступность обещает конкретные вещи (44 px, Escape,
 * контраст). Тест следит, чтобы обещания не размылись в общие слова.
 */
describe("a11y: содержание страницы", () => {
  it("проверки называют 44 px, Escape и контраст", () => {
    const text = CHECKS.map((c) => `${c.title} ${c.text}`).join(" ");
    expect(text).toContain("44");
    expect(text).toContain("Escape");
    expect(text.toLowerCase()).toContain("контраст");
  });

  it("исправления конкретные, а не «стало лучше»", () => {
    expect(FIXED.length).toBeGreaterThanOrEqual(3);
    for (const item of FIXED) expect(item.trim().length).toBeGreaterThan(25);
    expect(FIXED.join(" ").toLowerCase()).toContain("фокус");
  });

  it("сообщение о проблеме не требует технических знаний", () => {
    expect(REPORT.length).toBeGreaterThanOrEqual(2);
    expect(REPORT.join(" ")).toContain("Жалоба на ошибку на сайте");
    expect(JSON.stringify([CHECKS, FIXED, REPORT])).not.toMatch(/docs\/|src\/|supabase\.co|workers\.dev/i);
  });
});
