import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Карта сайта не должна выдавать редирект за отдельный раздел.
 *
 * Правило (docs/PHASE0-2026-12-07.md): если адрес из карты — страница, которая
 * только редиректит, текст пункта обязан содержать «Переход:» и называть,
 * куда именно ведёт. Дубли, содержимое которых уже есть на другой странице
 * карты (`/progress`, `/curriculum`, `/changelog`), в карте отсутствуют.
 */

const ROOT = process.cwd();
const MAP = path.join(ROOT, "src", "components", "site-map", "content.ts");
const APP = path.join(ROOT, "src", "app");

type Item = { href: string; title: string; text: string };

function mapItems(): Item[] {
  const source = readFileSync(MAP, "utf-8");
  const items: Item[] = [];
  const re = /\{ href: "([^"]+)", title: "([^"]*)", text: "([^"]*)" \}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    items.push({ href: match[1], title: match[2], text: match[3] });
  }
  return items;
}

function redirectsOf(route: string): string[] {
  const page = path.join(APP, route.replace(/^\//, ""), "page.tsx");
  try {
    const source = readFileSync(page, "utf-8");
    // `redirect("/x")`, `redirect(`/x${q}`)` и `redirect('/x')` — все формы.
    return [...source.matchAll(/redirect\(\s*[`'"]([^`'"]*)/g)].map((m) => m[1]);
  } catch {
    return [];
  }
}

describe("карта сайта и редиректы", () => {
  it("каждый редирект в карте подписан «Переход:»", () => {
    const offenders = mapItems()
      .filter((item) => redirectsOf(item.href).length > 0)
      .filter((item) => !item.text.includes("Переход:"))
      .map((item) => `${item.href} → ${item.title}`);
    expect(offenders, "ссылки-редиректы без пометки «Переход:»").toEqual([]);
  });

  it("пометка «Переход:» не стоит у страниц, которые не редиректят", () => {
    const offenders = mapItems()
      .filter((item) => item.text.includes("Переход:"))
      .filter((item) => redirectsOf(item.href).length === 0)
      .map((item) => `${item.href} → ${item.title}`);
    expect(offenders, "пометка «Переход:» у живой страницы").toEqual([]);
  });

  it("в карте нет удалённых дублей", () => {
    const hrefs = mapItems().map((item) => item.href);
    for (const gone of ["/curriculum", "/academic", "/changelog", "/progress"]) {
      expect(hrefs, `${gone} вернулся в карту`).not.toContain(gone);
    }
  });

  it("все адреса карты существуют как страницы", () => {
    const missing = mapItems()
      .map((item) => item.href)
      .filter((href) => {
        const page = path.join(APP, href.replace(/^\//, ""), "page.tsx");
        try {
          statSync(page);
          return false;
        } catch {
          return true;
        }
      });
    expect(missing).toEqual([]);
  });

  it("в админ-меню есть ссылки на файлы и подписи на снимке", () => {
    const nav = readFileSync(path.join(ROOT, "src", "components", "admin", "AdminNav.tsx"), "utf-8");
    expect(nav).toContain('href: "/admin/files"');
    expect(nav).toContain('href: "/admin/hotspots"');
  });
});
