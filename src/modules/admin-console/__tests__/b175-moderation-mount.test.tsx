import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { ADMIN_NAV_MANIFEST, adminNavHrefs, adminNavItem, duplicateAdminNavHrefs } from "../nav-manifest";
import { ADMIN_SECTIONS } from "@/components/admin/AdminNav";

/**
 * У-459 / B-175 — «Роли и быстрые фиксы» открывают заявки старост, а меню
 * админки описано манифестом.
 *
 * 1) Манифест совпадает с живым ADMIN_SECTIONS (разделы, порядок, href,
 *    подписи, описания, strictAdmin) — второй правды нет.
 * 2) В меню ровно один пункт /admin/moderation с описанием про запросы старост.
 * 3) Цепочка монтажа: страница → ModerationHub → вкладка fixes → ModerationPanel
 *    → ModerationRequests (заявки старост видны, а не потеряны).
 */
const ROOT = process.cwd();
const read = (...parts: string[]) => readFileSync(path.join(ROOT, ...parts), "utf8");

describe("B-175: меню админки из манифеста (У-459)", () => {
  it("манифест совпадает с живым ADMIN_SECTIONS", () => {
    expect(
      ADMIN_SECTIONS.map((section) => ({
        title: section.title,
        items: section.items.map((item) => ({
          href: item.href,
          label: item.label,
          short: item.short,
          strictAdmin: Boolean(item.strictAdmin),
          desc: item.desc,
        })),
      })),
    ).toEqual(
      ADMIN_NAV_MANIFEST.map((section) => ({
        title: section.title,
        items: section.items.map((item) => ({
          href: item.href,
          label: item.label,
          short: item.short,
          strictAdmin: item.strictAdmin,
          desc: item.desc,
        })),
      })),
    );
  });

  it("у каждого пункта манифеста есть страница, дублей href нет", () => {
    const missing = adminNavHrefs().filter(
      (href) => !existsSync(path.join(ROOT, "src", "app", href.replace(/^\//, ""), "page.tsx")),
    );
    expect(missing).toEqual([]);
    expect(duplicateAdminNavHrefs()).toEqual([]);
  });

  it("/admin/moderation встречается один раз и говорит про запросы старост", () => {
    expect(adminNavHrefs().filter((href) => href === "/admin/moderation")).toHaveLength(1);
    const item = adminNavItem("/admin/moderation");
    expect(item?.label).toBe("Модерация");
    expect(item?.desc).toMatch(/запросы старост/i);
    expect(item?.strictAdmin).toBe(true);
  });

  it("панель модерации и заявки старост смонтированы в /admin/moderation", () => {
    const page = read("src", "app", "admin", "moderation", "page.tsx");
    const hub = read("src", "components", "admin", "ModerationHub.tsx");
    const panel = read("src", "components", "admin", "panels", "ModerationPanel.tsx");

    expect(page).toMatch(/<ModerationHub\s*\/>/);
    expect(hub).toMatch(/import\s*\{\s*ModerationPanel\s*\}\s*from\s*"@\/components\/admin\/panels\/ModerationPanel"/);
    expect(hub).toMatch(/tab\s*===\s*"fixes"\s*\?\s*<ModerationPanel\s*\/>/);
    expect(panel).toMatch(/import\s*\{\s*ModerationRequests\s*\}/);
    expect(panel).toMatch(/<ModerationRequests/);
  });
});
