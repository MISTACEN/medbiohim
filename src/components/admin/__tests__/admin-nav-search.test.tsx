/**
 * Админ-меню выросло до 40+ пунктов — его ищут по названию и описанию.
 * Тест держит: поиск по desc, пустой запрос возвращает всё, «недавние»
 * не показывают текущую страницу, Ctrl/Cmd+K ставит курсор в поле.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/admin" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

import { ADMIN_SECTIONS } from "@/components/admin/AdminNav";
import {
  AdminSearch,
  RECENT_KEY,
  recentAdminNav,
  searchAdminNav,
} from "@/components/admin/AdminSearch";

const ALL_ITEMS = ADMIN_SECTIONS.flatMap((section) => section.items);

beforeEach(() => {
  nav.pathname = "/admin";
  window.localStorage.clear();
});

describe("поиск по админ-меню", () => {
  it("находит раздел по описанию, а не только по названию", () => {
    // «перетаскивание» есть только в desc пункта «Подписи на снимке».
    render(<AdminSearch sections={ADMIN_SECTIONS} />);

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "перетаскивание" } });

    const results = within(screen.getByTestId("admin-search-results"));
    expect(results.getByRole("link", { name: /Подписи на снимке/ })).toHaveAttribute("href", "/admin/hotspots");
    expect(results.queryByRole("link", { name: /Расписание/ })).toBeNull();
  });

  it("поиск без регистра и по short", () => {
    render(<AdminSearch sections={ADMIN_SECTIONS} />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ДЗ / ФАЙЛЫ" } });

    const results = within(screen.getByTestId("admin-search-results"));
    expect(results.getByRole("link", { name: /ДЗ, файлы, диагностика/ })).toBeInTheDocument();
  });

  it("пустой запрос — все пункты одним списком", () => {
    const hits = searchAdminNav(ADMIN_SECTIONS, "   ");
    expect(hits.map((hit) => hit.item.href)).toEqual(ALL_ITEMS.map((item) => item.href));
  });

  it("Esc сбрасывает запрос", () => {
    render(<AdminSearch sections={ADMIN_SECTIONS} />);
    const input = screen.getByRole("searchbox");
    fireEvent.change(input, { target: { value: "координаты" } });
    expect(screen.getByTestId("admin-search-results")).toBeInTheDocument();

    fireEvent.keyDown(input, { key: "Escape" });
    expect(input).toHaveValue("");
    expect(screen.queryByTestId("admin-search-results")).toBeNull();
  });
});

describe("«недавние» в админ-меню", () => {
  it("показывает последние страницы без текущей", () => {
    nav.pathname = "/admin/users";
    window.localStorage.setItem(
      RECENT_KEY,
      JSON.stringify(["/admin/users", "/admin/hotspots", "/admin/schedule", "/admin/tests", "/admin/files", "/admin/audit"])
    );

    render(<AdminSearch sections={ADMIN_SECTIONS} />);

    const block = within(screen.getByTestId("admin-search-recent"));
    const links = block.getAllByRole("link");
    expect(links).toHaveLength(5);
    expect(links.map((link) => link.getAttribute("href"))).not.toContain("/admin/users");
    expect(links[0]).toHaveAttribute("href", "/admin/hotspots");
    expect(block.getByRole("link", { name: /Аудит и откат/ })).toHaveAttribute("href", "/admin/audit");
  });

  it("recentAdminNav отбрасывает текущую и исчезнувшие ссылки", () => {
    const recent = recentAdminNav(ADMIN_SECTIONS, ["/admin/gone", "/admin/tests", "/admin"], "/admin");
    expect(recent.map((hit) => hit.item.href)).toEqual(["/admin/tests"]);
  });
});

describe("горячая клавиша поиска", () => {
  // jsdom не делает layout: getClientRects() всегда пустой. Стаб разбивает
  // «видим/скрыт» вручную, как это выглядит в реальном браузере для
  // display:none-экземпляра (мобильный/десктопный сайдбар по Tailwind).
  function stubRects(input: HTMLElement, visible: boolean) {
    Object.defineProperty(input, "getClientRects", {
      configurable: true,
      value: () => (visible ? [{ width: 1, height: 1 }] : []),
    });
  }

  it("Ctrl+K фокусирует поле", () => {
    render(<AdminSearch sections={ADMIN_SECTIONS} />);
    const input = screen.getByRole("searchbox");
    stubRects(input, true);
    expect(input).not.toHaveFocus();

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(input).toHaveFocus();
  });

  it("Cmd+K тоже фокусирует", () => {
    render(<AdminSearch sections={ADMIN_SECTIONS} />);
    const input = screen.getByRole("searchbox");
    stubRects(input, true);
    fireEvent.keyDown(window, { key: "K", metaKey: true });
    expect(input).toHaveFocus();
  });

  it("при двух экземплярах фокус получает только видимый", () => {
    // Оба вешают keydown на window; один «скрыт по CSS» (getClientRects пустой).
    render(
      <>
        <AdminSearch sections={ADMIN_SECTIONS} />
        <AdminSearch sections={ADMIN_SECTIONS} />
      </>
    );
    const [visibleInput, hiddenInput] = screen.getAllByRole("searchbox");
    stubRects(visibleInput, true);
    stubRects(hiddenInput, false);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    expect(visibleInput).toHaveFocus();
    expect(hiddenInput).not.toHaveFocus();
  });

  it("скрытый экземпляр не фокусирует поле даже на Ctrl+K", () => {
    render(<AdminSearch sections={ADMIN_SECTIONS} />);
    const input = screen.getByRole("searchbox");
    stubRects(input, false);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    expect(input).not.toHaveFocus();
  });
});
