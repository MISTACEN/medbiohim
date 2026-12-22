import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * OS-COMMAND-CENTER (инкремент 1): в палитре Ctrl+K есть секция «Действия».
 * Команда либо ведёт к существующей форме (переход), либо выполняет обратимое
 * клиентское действие — переключение светлой/тёмной темы.
 */
const api = vi.hoisted(() => ({ suggest: vi.fn() }));

vi.mock("next/navigation", async () => {
  const store = await import("./nav-store");
  return { useRouter: () => store.nav, useSearchParams: store.useMockSearchParams };
});

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock("@/lib/features-api", () => ({
  globalSearch: vi.fn(),
  suggestSearch: api.suggest,
}));

vi.mock("@/lib/api", () => ({
  hasToken: () => false,
  listSubjectsCatalog: async () => ({ ok: true, data: { items: [] } }),
}));

vi.mock("@/lib/settings-api", () => ({ getAccountSettings: vi.fn() }));

import { HeaderSearch } from "@/components/search/HeaderSearch";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { ACTIONS, actionCommands } from "@/components/search/model";
import { nav } from "./nav-store";

function renderPalette() {
  render(
    <ThemeProvider>
      <HeaderSearch />
    </ThemeProvider>,
  );
  return screen.getByLabelText("Поиск по платформе");
}

describe("команды действий палитры", () => {
  beforeEach(() => {
    api.suggest.mockReset().mockResolvedValue({ ok: true, data: { items: [], hint: "" } });
    localStorage.clear();
    document.documentElement.setAttribute("data-theme", "classic-light");
    document.documentElement.classList.remove("dark");
    nav.reset("");
    nav.push.mockClear();
  });

  it("в списке есть минимальный набор действий и честные адреса", () => {
    const labels = ACTIONS.map((action) => action.label);
    for (const required of ["Заметка", "Карточка", "Создать материал", "Настройки темы", "Помощь"]) {
      expect(labels).toContain(required);
    }
    expect(ACTIONS.length).toBeGreaterThanOrEqual(5);
    // Инкремент 2 (OS-COMMAND-CENTER-2): 6 команд из инкремента 1 + 4 новые.
    expect(ACTIONS.length).toBeLessThanOrEqual(10);
    for (const action of ACTIONS) {
      expect(Boolean(action.href) || Boolean(action.run)).toBe(true);
    }
  });

  it("фильтр по вводу оставляет нужные действия", () => {
    expect(actionCommands("").length).toBe(ACTIONS.length);
    expect(actionCommands("помощ").map((action) => action.id)).toEqual(["help"]);
    expect(actionCommands("светл").map((action) => action.id)).toEqual(["theme-toggle"]);
  });

  it("палитра показывает секцию «Действия» без ввода", () => {
    const input = renderPalette();
    fireEvent.focus(input);
    const block = screen.getByTestId("search-actions");
    expect(block.textContent).toContain("Действия");
    expect(block.textContent).toContain("Заметка");
    expect(block.textContent).toContain("Создать материал");
    expect(block.textContent).toContain("Помощь");
  });

  it("команда-переход открывает существующую форму", () => {
    const input = renderPalette();
    fireEvent.focus(input);
    fireEvent.click(screen.getByRole("button", { name: "Создать материал" }));
    expect(nav.push).toHaveBeenCalledWith("/builder");

    fireEvent.focus(input);
    fireEvent.click(screen.getByRole("button", { name: "Помощь" }));
    expect(nav.push).toHaveBeenCalledWith("/help");
  });

  it("«Переключить тему» меняет тему и сохраняет выбор", () => {
    const input = renderPalette();
    fireEvent.focus(input);
    expect(document.documentElement.getAttribute("data-theme")).toBe("classic-light");

    fireEvent.click(screen.getByRole("button", { name: "Переключить тему" }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("classic-dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("mb_app_theme")).toBe("classic-dark");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("ввод сужает и секцию действий", () => {
    const input = renderPalette();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "помощ" } });
    const block = screen.getByTestId("search-actions");
    expect(block.textContent).toContain("Помощь");
    expect(block.textContent).not.toContain("Создать материал");
  });
});
