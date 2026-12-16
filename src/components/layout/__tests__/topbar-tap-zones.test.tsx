import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-135 (аудит UI, п. 8): кнопки шапки на телефоне меньше 44×44 px, иконка
 * «Выйти» — 16 px вместо 20. Здесь контракт: у каждой кнопки/ссылки шапки
 * есть min-h-11 min-w-11 (или h-11 w-11 у аватара), у выхода иконка h-5 w-5.
 */

const auth = vi.hoisted(() => ({
  user: { id: "u1", name: "Иван Петров", hasAvatar: false } as
    | { id: string; name: string; hasAvatar?: boolean }
    | null,
  loading: false,
  logout: () => {},
}));

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => auth,
  AppUser: {},
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/components/theme/ThemeProvider", () => ({
  useTheme: () => ({ meta: { family: "classic", dark: false }, toggleClassicMode: () => {} }),
}));
vi.mock("@/components/search/HeaderSearch", () => ({ HeaderSearch: () => null }));
vi.mock("@/lib/api", () => ({
  getAvatarUrl: async () => null,
  getAnnouncements: async () => ({ ok: true, data: { items: [] }, requestId: "t" }),
}));

import { TopBar } from "@/components/layout/TopBar";

const has44 = (el: Element) => {
  const cls = el.className.split(/\s+/);
  return cls.includes("min-h-11") && cls.includes("min-w-11");
};

beforeEach(() => {
  auth.user = { id: "u1", name: "Иван Петров", hasAvatar: false };
});

describe("У-135: тап-зоны шапки 44 px", () => {
  it("кнопки и иконки шапки не меньше 44×44", async () => {
    render(<TopBar />);
    await waitFor(() => expect(screen.getByTitle("Выйти")).toBeInTheDocument());

    expect(has44(screen.getByLabelText("Открыть меню"))).toBe(true);
    expect(has44(screen.getByLabelText("Поиск по платформе"))).toBe(true);
    expect(has44(screen.getByTitle("Объявления"))).toBe(true);
    expect(has44(screen.getByLabelText("Сообщество"))).toBe(true);
    expect(has44(screen.getByTitle("Выйти"))).toBe(true);
    expect(has44(screen.getByTitle("Classic: светлая ↔ тёмная"))).toBe(true);

    const profile = screen.getByLabelText("Профиль");
    expect(profile.className.split(/\s+/)).toEqual(expect.arrayContaining(["h-11", "w-11"]));
  });

  it("иконка выхода — h-5 w-5", () => {
    render(<TopBar />);
    const icon = screen.getByTitle("Выйти").querySelector("svg");
    expect(icon).toBeTruthy();
    expect(icon!.getAttribute("class")).toContain("h-5");
    expect(icon!.getAttribute("class")).toContain("w-5");
    expect(icon!.getAttribute("class")).not.toMatch(/\bh-4\b/);
  });
});
