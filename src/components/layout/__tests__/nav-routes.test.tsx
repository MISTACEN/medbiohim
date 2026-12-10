/**
 * У-317/B-175: пункт меню не может вести в никуда.
 *
 * Тест читает единый список разделов (nav-config.ts) и требует, чтобы у каждого
 * href был настоящий `page.tsx`, а один маршрут встречался ровно один раз.
 * Раньше пункт добавляли в меню раньше страницы — и он отдавал 404.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  ACCOUNT_NAV,
  MORE_NAV,
  PRIMARY_NAV,
  SITE_NAV_HREFS,
  filterByAccess,
  filterByQuery,
} from "../nav-config";

const appDir = join(process.cwd(), "src", "app");

describe("карта сайта: пункт меню = существующий маршрут (У-317)", () => {
  it("у каждого пункта навигации есть page.tsx", () => {
    const missing = SITE_NAV_HREFS.filter((href) => !existsSync(join(appDir, href.replace(/^\//, ""), "page.tsx")));
    expect(missing).toEqual([]);
  });

  it("один маршрут — один пункт меню", () => {
    const duplicates = SITE_NAV_HREFS.filter((href, index) => SITE_NAV_HREFS.indexOf(href) !== index);
    expect(duplicates).toEqual([]);
  });

  it("снизу ровно четыре главных раздела, остальное — в «Ещё» (У-107/У-108)", () => {
    expect(PRIMARY_NAV).toHaveLength(4);
    expect(PRIMARY_NAV.map((item) => item.href)).toEqual(["/", "/schedule", "/subjects", "/study"]);
    const moreHrefs = [...MORE_NAV, ...ACCOUNT_NAV].map((item) => item.href);
    expect(moreHrefs.some((href) => PRIMARY_NAV.some((item) => item.href === href))).toBe(false);
  });

  it("«Ещё» находит пункт по русскому названию", () => {
    expect(filterByQuery(MORE_NAV, "библиотек").map((item) => item.href)).toEqual(["/library"]);
    expect(filterByQuery(MORE_NAV, "нет такого раздела")).toEqual([]);
  });

  it("без выданного раздела пункт скрывается, при keys=null — показывается", () => {
    const keys = new Set<string>();
    expect(filterByAccess(MORE_NAV, keys).some((item) => item.moduleKey)).toBe(false);
    expect(filterByAccess(MORE_NAV, null)).toHaveLength(MORE_NAV.length);
  });
});
