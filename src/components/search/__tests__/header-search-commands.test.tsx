import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Том VII, OS-02: поиск — это ещё и Command Center. Панель должна открываться по
 * Ctrl+K с готовыми безопасными командами (только навигация), а ввод — сужать их.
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

// HeaderSearch берёт переключение темы из ThemeProvider; в тесте команд
// проверяем только показ палитры, сам провайдер подменён.
vi.mock("@/components/theme/ThemeProvider", () => ({
  useTheme: () => ({
    theme: "classic-light",
    meta: { id: "classic-light", family: "classic", dark: false },
    setTheme: vi.fn(),
    toggleClassicMode: vi.fn(),
  }),
}));

vi.mock("@/lib/api", () => ({
  listSubjectsCatalog: async () => ({ ok: true, data: { items: [] } }),
}));

import { HeaderSearch } from "@/components/search/HeaderSearch";

describe("HeaderSearch — команды", () => {
  beforeEach(() => api.suggest.mockReset().mockResolvedValue({ ok: true, data: { items: [], hint: "" } }));

  it("панель с командами открывается по фокусу, без ввода", () => {
    render(<HeaderSearch />);
    const input = screen.getByLabelText("Поиск по платформе");
    fireEvent.focus(input);
    expect(screen.getByTestId("search-commands")).not.toBeNull();
    expect(screen.getByText("Тесты и банки")).not.toBeNull();
    expect(screen.getByText("Расписание")).not.toBeNull();
  });

  it("ввод сужает команды по имени и ключевым словам", () => {
    render(<HeaderSearch />);
    const input = screen.getByLabelText("Поиск по платформе");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "тест" } });
    expect(screen.getByText("Тесты и банки")).not.toBeNull();
    expect(screen.queryByText("Расписание")).toBeNull();
  });

  it("команды — только навигация: ни одной изменяющей подписи", () => {
    render(<HeaderSearch />);
    fireEvent.focus(screen.getByLabelText("Поиск по платформе"));
    const block = screen.getByTestId("search-commands");
    expect(/удал|созда|измен|очист/i.test(block.textContent || "")).toBe(false);
  });
});
