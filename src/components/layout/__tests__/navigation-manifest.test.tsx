import { existsSync } from "node:fs";
import { join } from "node:path";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-321/У-322: единый манифест навигации.
 *
 * Проверяем три вещи, которые раньше могли разойтись между Sidebar,
 * MobileNav и nav-config: подписи (один label на пункт), мобильный набор
 * (/tests есть на телефоне) и роли (/admin — только админу).
 */
import {
  NAV_MANIFEST,
  canSeeNavItem,
  mobileNavItems,
  navItemByHref,
  navItemsByGroup,
} from "@/lib/navigation-manifest";
import { ACCOUNT_NAV, MORE_NAV, PRIMARY_NAV, SITE_NAV_HREFS } from "@/components/layout/nav-config";

let auth: { user: { id: string; role?: string; groupRole?: string } | null } = { user: null };

vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/hooks/useModuleAccess", () => ({ useModuleAccess: () => ({ keys: null }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/components/layout/SiteFeedbackButton", () => ({ SiteFeedbackButton: () => null }));

import { MobileNav } from "@/components/layout/MobileNav";
import { Sidebar } from "@/components/layout/Sidebar";

const appDir = join(process.cwd(), "src", "app");

function linkHrefs(container: HTMLElement): string[] {
  return within(container)
    .getAllByRole("link")
    .map((link) => link.getAttribute("href") ?? "");
}

function linkLabels(container: HTMLElement): string[] {
  return within(container)
    .getAllByRole("link")
    .map((link) => link.textContent?.trim() ?? "");
}

beforeEach(() => {
  auth = { user: { id: "u1", role: "student" } };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("У-322 — манифест навигации: label / mobile / roles", () => {
  it("все пункты манифеста уникальны и ведут на существующие страницы", () => {
    const hrefs = NAV_MANIFEST.map((item) => item.href);
    expect(NAV_MANIFEST.length).toBeGreaterThanOrEqual(20);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    const missing = hrefs.filter(
      (href) => !existsSync(join(appDir, href.replace(/^\//, ""), "page.tsx")),
    );
    expect(missing).toEqual([]);
    expect(SITE_NAV_HREFS).toEqual(hrefs);
  });

  it("подписи на десктопе и телефоне не расходятся с манифестом", () => {
    const fromManifest = new Map(NAV_MANIFEST.map((item) => [item.href, item.label]));
    for (const item of [...PRIMARY_NAV, ...MORE_NAV, ...ACCOUNT_NAV]) {
      expect(fromManifest.get(item.href), `нет ${item.href} в манифесте`).toBe(item.label);
    }
    // Один label на пункт: дублей подписей среди пунктов нет.
    const labels = NAV_MANIFEST.map((item) => item.label);
    expect(new Set(labels).size).toBe(labels.length);
    // /admin — ровно один пункт с подписью «Админ».
    const admin = NAV_MANIFEST.filter((item) => item.href === "/admin");
    expect(admin).toHaveLength(1);
    expect(admin[0].label).toBe("Админ");
    expect(NAV_MANIFEST.filter((item) => item.label === "Админ")).toHaveLength(1);
    // У живых пунктов нет deprecatedAt.
    expect(NAV_MANIFEST.filter((item) => item.deprecatedAt)).toEqual([]);
  });

  it("мобильный набор задан manifest.mobile и содержит /tests", () => {
    const mobileHrefs = mobileNavItems().map((item) => item.href);
    expect(mobileHrefs).toContain("/tests");
    expect(mobileHrefs).toEqual(NAV_MANIFEST.filter((item) => item.mobile).map((item) => item.href));
    expect(mobileHrefs.length).toBe(NAV_MANIFEST.length);
    expect(navItemByHref("/tests")?.mobile).toBe(true);
    expect(navItemByHref("/tests")?.group).toBe("more");
    expect(navItemsByGroup("primary").map((item) => item.href)).toEqual([
      "/",
      "/schedule",
      "/subjects",
      "/study",
    ]);
  });

  it("/admin доступен только админу", () => {
    const admin = navItemByHref("/admin");
    expect(admin?.roles).toEqual(["admin"]);
    expect(canSeeNavItem(admin!, { role: "admin" })).toBe(true);
    expect(canSeeNavItem(admin!, { role: "student" })).toBe(false);
    expect(canSeeNavItem(admin!, { role: "teacher" })).toBe(false);
    expect(canSeeNavItem(admin!, { role: "moderator" })).toBe(false);
    expect(canSeeNavItem(admin!, { role: "student", groupRole: "starosta" })).toBe(false);

    // /teacher — teacher и admin, но не студент/модератор.
    const teacher = navItemByHref("/teacher");
    expect(canSeeNavItem(teacher!, { role: "teacher" })).toBe(true);
    expect(canSeeNavItem(teacher!, { role: "admin" })).toBe(true);
    expect(canSeeNavItem(teacher!, { role: "moderator" })).toBe(false);
    expect(canSeeNavItem(teacher!, { role: "student" })).toBe(false);

    // /group — только староста (groupRole).
    const group = navItemByHref("/group");
    expect(canSeeNavItem(group!, { role: "student", groupRole: "starosta" })).toBe(true);
    expect(canSeeNavItem(group!, { role: "admin" })).toBe(false);
  });

  it("студент не видит /admin в сайдбаре и в мобильном «Ещё», а /tests видит на обоих", () => {
    render(
      <>
        <Sidebar />
        <MobileNav />
      </>,
    );
    const aside = screen.getByRole("complementary");
    fireEvent.click(within(aside).getByRole("button", { name: /Ещё/ }));
    expect(within(aside).queryByRole("link", { name: "Админ" })).not.toBeInTheDocument();
    expect(within(aside).getByRole("link", { name: "Тесты" })).toHaveAttribute("href", "/tests");

    const bottom = screen.getByRole("navigation", { name: "Основная навигация" });
    fireEvent.click(within(bottom).getByRole("button", { name: /Ещё/ }));
    const sheet = screen.getByRole("dialog", { name: "Ещё разделы" });
    expect(within(sheet).queryByRole("link", { name: "Админ" })).not.toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: "Тесты" })).toHaveAttribute("href", "/tests");
  });

  it("админ видит /admin ровно с подписью «Админ» и на десктопе, и на телефоне", () => {
    auth = { user: { id: "a1", role: "admin" } };
    render(
      <>
        <Sidebar />
        <MobileNav />
      </>,
    );
    const aside = screen.getByRole("complementary");
    const adminLinks = within(aside)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href") === "/admin");
    expect(adminLinks).toHaveLength(1);
    expect(adminLinks[0].textContent?.trim()).toBe("Админ");

    const bottom = screen.getByRole("navigation", { name: "Основная навигация" });
    fireEvent.click(within(bottom).getByRole("button", { name: /Ещё/ }));
    const sheet = screen.getByRole("dialog", { name: "Ещё разделы" });
    const sheetAdmin = within(sheet)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href") === "/admin");
    expect(sheetAdmin).toHaveLength(1);
    expect(sheetAdmin[0].textContent?.trim()).toBe("Админ");
  });

  it("набор подписей студента на десктопе и телефоне совпадает", () => {
    render(
      <>
        <Sidebar />
        <MobileNav />
      </>,
    );
    const aside = screen.getByRole("complementary");
    fireEvent.click(within(aside).getByRole("button", { name: /Ещё/ }));
    const desktopLabels = linkLabels(aside);

    const bottom = screen.getByRole("navigation", { name: "Основная навигация" });
    const bottomHrefs = linkHrefs(bottom);
    const bottomLabels = linkLabels(bottom);
    fireEvent.click(within(bottom).getByRole("button", { name: /Ещё/ }));
    const sheet = screen.getByRole("dialog", { name: "Ещё разделы" });
    const mobileLabels = [...bottomLabels, ...linkLabels(sheet)];
    const expectedMobile = [
      ...PRIMARY_NAV.filter((item) => canSeeNavItem(item, { role: "student" })).map(
        (item) => item.short || item.label,
      ),
      ...[...MORE_NAV, ...ACCOUNT_NAV]
        .filter((item) => canSeeNavItem(item, { role: "student" }))
        .map((item) => item.label),
    ];
    expect(bottomHrefs).toEqual(PRIMARY_NAV.map((item) => item.href));
    expect([...desktopLabels].sort()).toEqual([
      ...PRIMARY_NAV.map((item) => item.label),
      ...MORE_NAV.map((item) => item.label),
      ...ACCOUNT_NAV.filter((item) => canSeeNavItem(item, { role: "student" })).map((item) => item.label),
    ].sort());
    expect(mobileLabels.sort()).toEqual(expectedMobile.sort());
  });
});
