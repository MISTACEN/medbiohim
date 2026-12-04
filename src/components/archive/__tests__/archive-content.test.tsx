import { describe, expect, it } from "vitest";

import { FORMATS, GAPS, HOLDINGS } from "../content";

/**
 * Архив обещает конкретные числа и форматы. Тест следит, чтобы страница не
 * превратилась в «у нас всё есть»: пробелы обязаны оставаться в тексте.
 */
describe("archive: содержание страницы", () => {
  it("числа каталога названы, а не размыты", () => {
    const text = HOLDINGS.map((h) => h.text).join(" ");
    expect(text).toMatch(/87/);
    expect(text).toMatch(/69/);
    expect(text).toMatch(/189/);
  });

  it("форматы различают текст и скан", () => {
    const text = FORMATS.map((f) => `${f.title} ${f.text}`).join(" ").toLowerCase();
    expect(text).toContain("текстовым слоем");
    expect(text).toContain("скан");
  });

  it("пробелы перечислены честно", () => {
    expect(GAPS.length).toBeGreaterThanOrEqual(2);
    expect(GAPS.join(" ").toLowerCase()).toContain("без эталона");
    expect(GAPS.join(" ")).not.toMatch(/TODO|скоро|lorem/i);
  });

  it("нет внутренних путей и приватных адресов", () => {
    expect(JSON.stringify([HOLDINGS, FORMATS, GAPS])).not.toMatch(/docs\/|src\/|supabase\.co|workers\.dev/i);
  });
});
