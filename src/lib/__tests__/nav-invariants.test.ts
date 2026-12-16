import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  collectAnchorIds,
  collectHrefLiterals,
  duplicateHrefs,
  missingAnchorTargets,
  missingNavRoutes,
  routeFileFor,
  routePathFor,
} from "@/lib/nav-invariants";

/**
 * У-317: нельзя добавить пункт меню, которого нет как маршрута.
 *
 * Тест читает исходники всех меню-списков (боковое/мобильное меню, палитра
 * Ctrl+K, админка, якоря настроек) и требует, чтобы за каждой ссылкой была
 * страница `src/app/**\/page.tsx`, а один маршрут не встречался дважды.
 */
const ROOT = process.cwd();
const APP_DIR = join(ROOT, "src", "app");
const read = (...parts: string[]) => readFileSync(join(ROOT, ...parts), "utf8");
const exists = (file: string) => existsSync(join(APP_DIR, file));

const MENUS = [
  { name: "меню сайта", file: ["src", "components", "layout", "nav-config.ts"], min: 20 },
  { name: "админка", file: ["src", "components", "admin", "AdminNav.tsx"], min: 30 },
  { name: "палитра Ctrl+K", file: ["src", "components", "search", "HeaderSearch.tsx"], min: 10 },
] as const;

describe("меню = маршрут (У-317)", () => {
  it("нормализует ссылку в файл страницы", () => {
    expect(routePathFor("/tests?view=questions#top")).toBe("/tests");
    expect(routePathFor("/settings/")).toBe("/settings");
    expect(routePathFor("/")).toBe("/");
    expect(routeFileFor("/")).toBe("page.tsx");
    expect(routeFileFor("/tests?view=questions")).toBe("tests/page.tsx");
    expect(routeFileFor("/admin/moderation")).toBe("admin/moderation/page.tsx");
    expect(routeFileFor("https://example.org")).toBe("");
  });

  it("сам инвариант ловит пункт без страницы", () => {
    expect(missingNavRoutes(["/", "/nope"], exists)).toEqual(["/nope"]);
    expect(duplicateHrefs(["/tests", "/study", "/tests"])).toEqual(["/tests"]);
    // Разные экраны одного маршрута (каталог и банк вопросов) — не дубли.
    expect(duplicateHrefs(["/tests", "/tests?view=questions"])).toEqual([]);
  });

  for (const menu of MENUS) {
    it(`${menu.name}: у каждого пункта есть page.tsx`, () => {
      const hrefs = collectHrefLiterals(read(...menu.file));
      expect(hrefs.length, `в ${menu.file.join("/")} не найдено ссылок — сломался разбор`).toBeGreaterThanOrEqual(menu.min);
      expect(missingNavRoutes(hrefs, exists)).toEqual([]);
    });

    it(`${menu.name}: один маршрут — один пункт`, () => {
      const hrefs = collectHrefLiterals(read(...menu.file));
      expect(duplicateHrefs(hrefs)).toEqual([]);
    });
  }

  it("якоря настроек ведут на существующие секции страницы", () => {
    const ids = collectAnchorIds(read("src", "components", "settings", "SettingsAnchors.tsx"));
    expect(ids.length).toBeGreaterThanOrEqual(5);
    const page = read("src", "app", "settings", "page.tsx");
    expect(missingAnchorTargets(ids, page)).toEqual([]);
  });
});
