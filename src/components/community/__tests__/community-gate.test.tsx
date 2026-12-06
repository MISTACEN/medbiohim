import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Ф1-20 (B-250-смежный гейт, «/community без гейта»): анониму нельзя
 * показывать форму поста — только приглашение войти. Форма и лента принадлежат
 * участникам группы, а публичный рендер выглядел как «можно писать с улицы».
 */

let auth: { user: { id: string; groupId?: string } | null; loading: boolean } = { user: null, loading: false };

vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/components/community/PostDiscussion", () => ({ PostDiscussion: () => null }));

const api = {
  listCommunityPosts: vi.fn(),
  createCommunityPost: vi.fn(),
  me: vi.fn(),
  getAvatarUrl: vi.fn(),
};
vi.mock("@/lib/api", () => ({
  listCommunityPosts: (...a: unknown[]) => api.listCommunityPosts(...a),
  createCommunityPost: (...a: unknown[]) => api.createCommunityPost(...a),
  me: (...a: unknown[]) => api.me(...a),
  getAvatarUrl: (...a: unknown[]) => api.getAvatarUrl(...a),
}));

import CommunityPage from "@/app/community/page";

const ok = <T,>(data: T) => ({ ok: true as const, data, requestId: "test" });

beforeEach(() => {
  vi.clearAllMocks();
  auth = { user: null, loading: false };
  api.listCommunityPosts.mockResolvedValue(ok({ items: [] }));
  api.me.mockResolvedValue(ok({ groups: [] }));
});

describe("/community: гейт для анонима", () => {
  it("гостю — приглашение войти, без формы и без запроса ленты", async () => {
    render(<CommunityPage />);

    expect(await screen.findByRole("link", { name: "Войти" })).toBeTruthy();
    expect(screen.queryByPlaceholderText("Заголовок")).toBeNull();
    expect(screen.queryByPlaceholderText("Текст сообщения…")).toBeNull();
    expect(api.listCommunityPosts).not.toHaveBeenCalled();
  });

  it("участнику группы форма доступна, лента запрашивается", async () => {
    auth = { user: { id: "u1", groupId: "g1" }, loading: false };
    api.me.mockResolvedValue(ok({ groups: [{ id: "g1", name: "Группа 1" }] }));

    render(<CommunityPage />);

    expect(await screen.findByPlaceholderText("Заголовок")).toBeTruthy();
    await waitFor(() => expect(api.listCommunityPosts).toHaveBeenCalled());
    expect(screen.queryByRole("link", { name: "Войти" })).toBeNull();
  });
});
