import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * B-249 / Ф1-15: TopBar запрашивал `/storage/avatar/<id>` для любого вошедшего
 * пользователя, поэтому на каждой странице в сети висел 404. Запрос нужен только
 * при наличии загруженного аватара (`hasAvatar` из профиля), иначе — инициалы.
 */

let auth: { user: { id: string; name: string; hasAvatar?: boolean } | null; loading: boolean; logout: () => void } = {
  user: null,
  loading: false,
  logout: () => {},
};

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => auth,
  // TopBar импортирует только useAuth; остальное — на случай транзитивных импортов.
  AppUser: {},
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/components/theme/ThemeProvider", () => ({
  useTheme: () => ({ meta: { family: "classic", dark: false }, toggleClassicMode: () => {} }),
}));
vi.mock("@/components/search/HeaderSearch", () => ({ HeaderSearch: () => null }));

const api = { getAvatarUrl: vi.fn(), getAnnouncements: vi.fn() };
vi.mock("@/lib/api", () => ({
  getAvatarUrl: (...a: unknown[]) => api.getAvatarUrl(...a),
  getAnnouncements: (...a: unknown[]) => api.getAnnouncements(...a),
}));

import { TopBar } from "@/components/layout/TopBar";

beforeEach(() => {
  vi.clearAllMocks();
  api.getAvatarUrl.mockResolvedValue("blob:avatar");
  api.getAnnouncements.mockResolvedValue({ ok: true, data: { items: [] }, requestId: "test" });
});

describe("TopBar: аватар запрашивается только при наличии", () => {
  it("без загруженного аватара — запроса нет (нет 404 на каждой странице)", async () => {
    auth = { user: { id: "u1", name: "Иван Петров", hasAvatar: false }, loading: false, logout: () => {} };

    render(<TopBar />);

    await waitFor(() => expect(api.getAnnouncements).toHaveBeenCalled());
    expect(api.getAvatarUrl).not.toHaveBeenCalled();
  });

  it("с аватаром — запрос уходит с id пользователя", async () => {
    api.getAvatarUrl.mockResolvedValue("blob:avatar");
    auth = { user: { id: "u1", name: "Иван Петров", hasAvatar: true }, loading: false, logout: () => {} };

    render(<TopBar />);

    await waitFor(() => expect(api.getAvatarUrl).toHaveBeenCalledWith("u1"));
  });

  it("старый воркер без признака — поведение прежнее, аватары не пропадают", async () => {
    auth = { user: { id: "u1", name: "Иван Петров" }, loading: false, logout: () => {} };

    render(<TopBar />);

    await waitFor(() => expect(api.getAvatarUrl).toHaveBeenCalledWith("u1"));
  });
});
