import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-107: одна навигация на десктоп и телефон. Сайдбар и нижнее меню берут
 * пункты из одного списка (nav-config.ts): одни и те же 4 главных раздела,
 * остальное — в «Ещё» с поиском. Здесь проверяется паритет, а не отдельные
 * списки: набор ссылок и результат поиска на обеих платформах совпадают.
 */

let auth: { user: { id: string; role?: string; groupRole?: string } | null } = { user: null };
let pathname = "/";

vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/hooks/useModuleAccess", () => ({ useModuleAccess: () => ({ keys: null }) }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("@/components/layout/SiteFeedbackButton", () => ({ SiteFeedbackButton: () => null }));

import { MobileNav } from "@/components/layout/MobileNav";
import { Sidebar } from "@/components/layout/Sidebar";
import { ACCOUNT_NAV, MORE_NAV, PRIMARY_NAV } from "../nav-config";

const studentVisibleHrefs = [...PRIMARY_NAV, ...MORE_NAV, ...ACCOUNT_NAV]
  .filter((item) => !item.adminOnly && !item.teacherOnly && !item.starostaOnly)
  .map((item) => item.href);

function hrefs(container: HTMLElement): string[] {
  return within(container)
    .getAllByRole("link")
    .map((link) => link.getAttribute("href") ?? "");
}

beforeEach(() => {
  auth = { user: { id: "u1", role: "student" } };
  pathname = "/";
});

describe("паритет навигации десктоп ↔ телефон (У-107)", () => {
  it("внизу те же 4 раздела в том же порядке, что и в начале бокового меню", () => {
    render(
      <>
        <Sidebar />
        <MobileNav />
      </>,
    );
    const aside = screen.getByRole("complementary");
    const bottom = screen.getByRole("navigation", { name: "Основная навигация" });

    const bottomLinks = hrefs(bottom);
    expect(bottomLinks).toEqual(PRIMARY_NAV.map((item) => item.href));
    expect(bottomLinks).toHaveLength(4);
    expect(hrefs(aside).slice(0, 4)).toEqual(bottomLinks);
    expect(
      within(bottom)
        .getAllByRole("link")
        .map((link) => link.textContent?.trim()),
    ).toEqual(["Главная", "Расписание", "Предметы", "Учёба"]);
  });

  it("все разделы студента достижимы и на десктопе, и на телефоне — один набор href", () => {
    render(
      <>
        <Sidebar />
        <MobileNav />
      </>,
    );
    const aside = screen.getByRole("complementary");

    // Десктоп: раскрываем «Ещё» и собираем все ссылки сайдбара.
    fireEvent.click(within(aside).getByRole("button", { name: /Ещё/ }));
    const desktopHrefs = new Set(hrefs(aside));

    // Телефон: 4 внизу + лист «Ещё».
    const bottom = screen.getByRole("navigation", { name: "Основная навигация" });
    const bottomHrefs = hrefs(bottom);
    fireEvent.click(within(bottom).getByRole("button", { name: /Ещё/ }));
    const sheet = screen.getByRole("dialog", { name: "Ещё разделы" });
    const mobileHrefs = new Set([...bottomHrefs, ...hrefs(sheet)]);

    expect([...desktopHrefs].sort()).toEqual([...studentVisibleHrefs].sort());
    expect([...mobileHrefs].sort()).toEqual([...studentVisibleHrefs].sort());
  });

  // У-114: хаб /tests был в маршрутах, но не в манифесте навигации — пункт
  // не должен снова потеряться ни на десктопе, ни на телефоне.
  it("хаб тестов /tests есть в меню и на десктопе, и на телефоне", () => {
    expect(studentVisibleHrefs).toContain("/tests");
    render(
      <>
        <Sidebar />
        <MobileNav />
      </>,
    );
    const aside = screen.getByRole("complementary");
    fireEvent.click(within(aside).getByRole("button", { name: /Ещё/ }));
    expect(within(aside).getByRole("link", { name: "Тесты" })).toBeInTheDocument();

    const bottom = screen.getByRole("navigation", { name: "Основная навигация" });
    fireEvent.click(within(bottom).getByRole("button", { name: /Ещё/ }));
    const sheet = screen.getByRole("dialog", { name: "Ещё разделы" });
    expect(within(sheet).getByRole("link", { name: "Тесты" })).toBeInTheDocument();
  });

  it("поиск в «Ещё» на десктопе и телефоне даёт одинаковый результат", () => {
    render(
      <>
        <Sidebar />
        <MobileNav />
      </>,
    );
    const aside = screen.getByRole("complementary");

    fireEvent.click(within(aside).getByRole("button", { name: /Ещё/ }));
    fireEvent.change(within(aside).getByRole("textbox", { name: "Поиск раздела в меню" }), {
      target: { value: "библиотек" },
    });
    expect(within(aside).getByRole("link", { name: "Библиотека" })).toBeInTheDocument();
    expect(within(aside).queryByRole("link", { name: "Сообщество" })).not.toBeInTheDocument();

    const bottom = screen.getByRole("navigation", { name: "Основная навигация" });
    fireEvent.click(within(bottom).getByRole("button", { name: /Ещё/ }));
    const sheet = screen.getByRole("dialog", { name: "Ещё разделы" });
    fireEvent.change(within(sheet).getByRole("textbox", { name: "Поиск раздела" }), {
      target: { value: "библиотек" },
    });
    expect(within(sheet).getByRole("link", { name: "Библиотека" })).toBeInTheDocument();
    expect(within(sheet).queryByRole("link", { name: "Сообщество" })).not.toBeInTheDocument();
  });
});
