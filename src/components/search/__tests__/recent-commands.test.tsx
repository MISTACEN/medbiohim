import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * OS-COMMAND-CENTER (инкремент 2): 4 новые команды действий и блок «Недавние».
 * Адреса сверены с экранами-приёмниками: `/tools` читает `?tab=tutor` (`/tutor`
 * — редирект), `/progress` — своя страница, `/tests` читает `?view=history`,
 * на `/settings` есть якорь `#section-account` (Профиль).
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
import { ACTIONS, actionCommands, findAction } from "@/components/search/model";
import {
  RECENT_LIMIT,
  RECENT_STORAGE_KEY,
  loadRecent,
  pushRecent,
  recordRecent,
  type RecentStorage,
} from "@/lib/search-recent";
import { nav } from "./nav-store";

function renderPalette() {
  render(
    <ThemeProvider>
      <HeaderSearch />
    </ThemeProvider>,
  );
  return screen.getByLabelText("Поиск по платформе");
}

function memoryStorage(initial: Record<string, string> = {}): RecentStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = String(value);
    },
  };
}

describe("OS-COMMAND-CENTER-2: новые команды и «Недавние»", () => {
  beforeEach(() => {
    api.suggest.mockReset().mockResolvedValue({ ok: true, data: { items: [], hint: "" } });
    localStorage.clear();
    document.documentElement.setAttribute("data-theme", "classic-light");
    document.documentElement.classList.remove("dark");
    nav.reset("");
    nav.push.mockClear();
  });

  it("в ACTIONS есть 4 новые команды с реальными маршрутами", () => {
    const expected: Array<[string, string]> = [
      ["tutor", "/tools?tab=tutor"],
      ["progress", "/progress"],
      ["my-tests", "/tests?view=history"],
      ["profile", "/settings#section-account"],
    ];
    for (const [id, href] of expected) {
      const action = findAction(id);
      expect(action, `команда ${id}`).toBeDefined();
      expect(action?.href).toBe(href);
      expect(action?.label.length).toBeGreaterThan(0);
      expect(action?.hint).toContain(href.split("#")[0].split("?")[0]);
    }
    expect(ACTIONS.length).toBe(10);
  });

  it("новые команды находятся по русским ключам и латинице", () => {
    expect(actionCommands("тьютор").map((a) => a.id)).toContain("tutor");
    expect(actionCommands("tutor").map((a) => a.id)).toContain("tutor");
    expect(actionCommands("аналитика").map((a) => a.id)).toContain("progress");
    expect(actionCommands("progress").map((a) => a.id)).toContain("progress");
    expect(actionCommands("мои тесты").map((a) => a.id)).toContain("my-tests");
    expect(actionCommands("сессия").map((a) => a.id)).toContain("my-tests");
    expect(actionCommands("профиль").map((a) => a.id)).toEqual(["profile"]);
    expect(actionCommands("settings").map((a) => a.id)).toContain("profile");
  });

  it("на первом запуске блок «Недавние» не показывается", () => {
    const input = renderPalette();
    fireEvent.focus(input);
    expect(screen.queryByTestId("search-recent")).toBeNull();
    expect(screen.getByTestId("search-actions")).not.toBeNull();
  });

  it("после выбора команда попадает в «Недавние» и сохраняется в localStorage", () => {
    const input = renderPalette();
    fireEvent.focus(input);
    fireEvent.click(screen.getByRole("button", { name: "Спросить тьютора" }));
    expect(nav.push).toHaveBeenCalledWith("/tools?tab=tutor");

    const saved = JSON.parse(localStorage.getItem(RECENT_STORAGE_KEY) || "[]");
    expect(saved).toEqual([{ id: "tutor", label: "Спросить тьютора" }]);

    fireEvent.focus(input);
    const block = screen.getByTestId("search-recent");
    expect(block.textContent).toContain("Недавние");
    expect(block.textContent).toContain("Спросить тьютора");

    // При вводе запроса «Недавние» скрываются, чтобы не мешать поиску.
    fireEvent.change(input, { target: { value: "кровь" } });
    expect(screen.queryByTestId("search-recent")).toBeNull();
  });

  it("клик по «Недавним» ведёт по href команды", () => {
    const input = renderPalette();
    fireEvent.focus(input);
    fireEvent.click(screen.getByRole("button", { name: "Прогресс" }));
    expect(nav.push).toHaveBeenLastCalledWith("/progress");

    nav.push.mockClear();
    fireEvent.focus(input);
    const block = screen.getByTestId("search-recent");
    fireEvent.click(block.querySelector("button") as HTMLButtonElement);
    expect(nav.push).toHaveBeenCalledWith("/progress");
  });

  it("максимум 5 «Недавних», свежие первыми, дубль поднимается наверх", () => {
    let list: Array<{ id: string; label: string }> = [];
    for (let i = 1; i <= 7; i++) {
      list = pushRecent(list, { id: "c" + i, label: "Команда " + i });
    }
    expect(list).toHaveLength(RECENT_LIMIT);
    expect(list.map((item) => item.id)).toEqual(["c7", "c6", "c5", "c4", "c3"]);

    list = pushRecent(list, { id: "c5", label: "Команда 5" });
    expect(list.map((item) => item.id)).toEqual(["c5", "c7", "c6", "c4", "c3"]);
  });

  it("recordRecent пишет в хранилище не больше 5 записей", () => {
    const storage = memoryStorage();
    for (let i = 1; i <= 6; i++) {
      recordRecent(storage, { id: "x" + i, label: "X" + i });
    }
    const stored = loadRecent(storage);
    expect(stored).toHaveLength(5);
    expect(stored.map((item) => item.id)).toEqual(["x6", "x5", "x4", "x3", "x2"]);
  });

  it("битый JSON в localStorage не роняет палитру", () => {
    localStorage.setItem(RECENT_STORAGE_KEY, "{не json");
    expect(loadRecent(localStorage)).toEqual([]);
    expect(loadRecent(memoryStorage({ [RECENT_STORAGE_KEY]: "null" }))).toEqual([]);
    expect(loadRecent(memoryStorage({ [RECENT_STORAGE_KEY]: JSON.stringify([{ id: 1 }, { id: "ok", label: "Ок" }]) })))
      .toEqual([{ id: "ok", label: "Ок" }]);

    const input = renderPalette();
    fireEvent.focus(input);
    expect(screen.queryByTestId("search-recent")).toBeNull();
    expect(screen.getByTestId("search-actions")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Помощь" }));
    expect(nav.push).toHaveBeenCalledWith("/help");
  });

  it("недоступный localStorage (исключение) не мешает выбору команды", () => {
    const broken: RecentStorage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadRecent(broken)).toEqual([]);
    expect(recordRecent(broken, { id: "help", label: "Помощь" })).toEqual([{ id: "help", label: "Помощь" }]);
  });
});
