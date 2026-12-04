import { describe, expect, it } from "vitest";

import { HELP_LINES, RULES, SOURCES } from "../content";

/**
 * Страница «Откуда материал» — библиография. Тест держит два правила проекта:
 * ссылки ведут внутрь сайта, а формулировки не обещают того, чего в источниках
 * нет (эталон только из пособия).
 */
describe("sources: содержание страницы", () => {
  it("у каждого предмета есть хотя бы один источник и внутренняя ссылка", () => {
    expect(SOURCES.length).toBeGreaterThanOrEqual(4);
    for (const group of SOURCES) {
      expect(group.href.startsWith("/subjects/")).toBe(true);
      expect(group.items.length).toBeGreaterThanOrEqual(1);
      for (const item of group.items) {
        expect(item.title.trim().length).toBeGreaterThan(4);
        expect(item.note.trim().length).toBeGreaterThan(15);
      }
    }
  });

  it("слаги предметов не выдуманы — только известные курсы", () => {
    const known = new Set([
      "/subjects/physiology",
      "/subjects/histology",
      "/subjects/chemistry_organic_physical",
      "/subjects/inorganic_chemistry",
      "/subjects/probability",
    ]);
    for (const group of SOURCES) expect(known.has(group.href)).toBe(true);
  });

  it("правила называют методичку и честный отказ от эталона", () => {
    const text = RULES.map((r) => `${r.title} ${r.text}`).join(" ").toLowerCase();
    expect(text).toContain("методичк");
    expect(text).toContain("эталон");
  });

  it("нет внутренних путей и приватных адресов", () => {
    const text = JSON.stringify([SOURCES, RULES, HELP_LINES]);
    expect(text).not.toMatch(/docs\/|src\/|supabase\.co|workers\.dev/i);
  });
});
