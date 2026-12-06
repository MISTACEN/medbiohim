/**
 * B-041: пункт меню вёл на несуществующий маршрут и отдавал 404. Тест держит
 * правило: каждый href из ADMIN_SECTIONS указывает на реальный page.tsx.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ADMIN_SECTIONS } from "@/components/admin/AdminNav";
import AdminFilesPage from "@/app/admin/files/page";

const appDir = join(process.cwd(), "src", "app");

describe("навигация админки без мёртвых ссылок (B-041)", () => {
  it("у каждого пункта есть страница", () => {
    const hrefs = ADMIN_SECTIONS.flatMap((section) => section.items.map((item) => item.href));
    const missing = hrefs.filter((href) => !existsSync(join(appDir, href.replace(/^\//, ""), "page.tsx")));
    expect(missing).toEqual([]);
  });

  it("один маршрут — один пункт меню (B-175)", () => {
    const hrefs = ADMIN_SECTIONS.flatMap((section) => section.items.map((item) => item.href));
    const duplicates = hrefs.filter((href, index) => hrefs.indexOf(href) !== index);
    expect(duplicates).toEqual([]);
  });

  it("/admin/moderation смонтирован и ведёт к заявкам старост", () => {
    const hrefs = ADMIN_SECTIONS.flatMap((section) => section.items.map((item) => item.href));
    expect(hrefs.filter((href) => href === "/admin/moderation")).toHaveLength(1);
  });

  it("/admin/files честно объясняет, где ДЗ и файлы, вместо 404", () => {
    render(<AdminFilesPage />);
    expect(screen.getByRole("heading", { level: 1, name: /Отдельной страницы файлов нет/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Перейти в «ДЗ, файлы и диагностика»/ })).toHaveAttribute("href", "/admin/tools");
  });
});
