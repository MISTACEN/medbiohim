import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-107/У-108: нижняя навигация — те же четыре раздела, что и на десктопе,
 * плюс «Ещё» с поиском. Раньше на телефоне был отдельный список
 * (Учёба, Вуз, ДЗ, Группа), и «Расписание»/«Предметы» были недостижимы в один тап.
 */

let auth: { user: { id: string; role?: string; groupRole?: string } | null } = { user: null };

vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/hooks/useModuleAccess", () => ({ useModuleAccess: () => ({ keys: null }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

import { MobileNav } from "@/components/layout/MobileNav";

beforeEach(() => {
  auth = { user: { id: "u1", role: "student" } };
});

describe("MobileNav: одна навигация с десктопом (У-107/У-108)", () => {
  it("внизу четыре главных раздела и «Ещё»", () => {
    render(<MobileNav />);
    const nav = screen.getByRole("navigation", { name: "Основная навигация" });
    expect(within(nav).getAllByRole("link")).toHaveLength(4);
    expect(within(nav).getByRole("button", { name: /Ещё/ })).toHaveAttribute("aria-expanded", "false");
  });

  it("«Ещё» открывает лист с поиском и остальными разделами", () => {
    render(<MobileNav />);

    fireEvent.click(screen.getByRole("button", { name: /Ещё/ }));

    const dialog = screen.getByRole("dialog", { name: "Ещё разделы" });
    expect(within(dialog).getByRole("link", { name: "Библиотека" })).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Настройки" })).toBeInTheDocument();

    fireEvent.change(within(dialog).getByRole("textbox", { name: "Поиск раздела" }), {
      target: { value: "библиотек" },
    });
    expect(within(dialog).getByRole("link", { name: "Библиотека" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("link", { name: "Настройки" })).not.toBeInTheDocument();
  });

  it("учитель видит только кабинет и профиль, без «Ещё»", () => {
    auth = { user: { id: "t1", role: "teacher" } };
    render(<MobileNav />);
    const nav = screen.getByRole("navigation", { name: "Основная навигация" });
    expect(within(nav).getAllByRole("link")).toHaveLength(2);
    expect(within(nav).queryByRole("button", { name: /Ещё/ })).not.toBeInTheDocument();
  });
});
