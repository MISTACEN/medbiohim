import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { MAP } from "../content";

/**
 * Карта сайта бесполезна, если ведёт на 404. Тест сверяет каждую ссылку с
 * файлом страницы: `src/app/<href>/page.tsx` должен существовать.
 */
describe("site-map: ссылки ведут на реальные страницы", () => {
  const links = MAP.flatMap((group) => group.links);

  it("все href указывают на существующий page.tsx", () => {
    const missing = links
      .filter((link) => !existsSync(join(process.cwd(), "src/app", link.href.replace(/^\//, ""), "page.tsx")))
      .map((link) => link.href);
    expect(missing).toEqual([]);
  });

  it("группы непустые и без дублей адресов", () => {
    expect(MAP.length).toBeGreaterThanOrEqual(5);
    for (const group of MAP) expect(group.links.length).toBeGreaterThanOrEqual(4);
    const hrefs = links.map((l) => l.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("у каждой ссылки есть объяснение", () => {
    for (const link of links) {
      expect(link.title.length).toBeGreaterThan(2);
      expect(link.text.length).toBeGreaterThan(15);
    }
  });
});
