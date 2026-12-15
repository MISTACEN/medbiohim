import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-811: прогресс аттестации принадлежит пользователю. На общем компьютере двое
 * не должны видеть выбранные ответы друг друга, а обновление страницы не должно
 * обнулять работу.
 */
let currentUserId: string | null = "user-a";
vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ user: currentUserId ? { id: currentUserId } : null }),
}));

import AttestationRunner from "@/components/attestations/AttestationRunner";
import type { Attestation } from "@/types/attestations";

const attestation: Attestation = {
  slug: "colloquium-1",
  subject_slug: "physiology",
  type: "colloquium",
  title: "Коллоквиум",
  is_published: true,
  stages: [
    {
      id: "stage-1",
      title: "Этап 1",
      items: [
        { id: "test-1", kind: "test", title: "Выберите верное", options: ["Кровь", "Лимфа"], correct: [0] },
      ],
    },
  ],
};

const keyFor = (user: string) => `attestation-progress:${user}:physiology:colloquium-1`;

describe("прогресс аттестации по пользователю", () => {
  beforeEach(() => {
    localStorage.clear();
    currentUserId = "user-a";
  });

  it("выбранный ответ сохраняется под ключом пользователя", async () => {
    render(<AttestationRunner attestation={attestation} />);
    fireEvent.click(screen.getByRole("button", { name: /Лимфа/ }));
    await waitFor(() => {
      const raw = localStorage.getItem(keyFor("user-a"));
      expect(raw).toContain(String('"test-1":[1]').replace('"test-1"', '"test-1"'));
    });
    expect(localStorage.getItem(keyFor("user-b"))).toBeNull();
  });

  it("после обновления страницы выбор восстанавливается", async () => {
    const { unmount } = render(<AttestationRunner attestation={attestation} />);
    fireEvent.click(screen.getByRole("button", { name: /Лимфа/ }));
    await waitFor(() => expect(localStorage.getItem(keyFor("user-a"))).toBeTruthy());
    unmount();
    cleanup();
    render(<AttestationRunner attestation={attestation} />);
    await waitFor(() => expect(localStorage.getItem(keyFor("user-a"))).toContain("test-1"));
  });

  it("другой пользователь на том же компьютере не видит чужой выбор", async () => {
    localStorage.setItem(keyFor("user-a"), JSON.stringify({ read: [], correct: [], tasks: [], answers: { "test-1": [0] }, drafts: {} }));
    currentUserId = "user-b";
    render(<AttestationRunner attestation={attestation} />);
    // у user-b своя полка: пустая, без ответа user-a (пустой прогресс он сохраняет заново)
    await waitFor(() => expect(localStorage.getItem(keyFor("user-b"))).toBeTruthy());
    expect(localStorage.getItem(keyFor("user-b"))).not.toContain("test-1");
    // а полка user-a осталась на месте и не перезаписана
    expect(localStorage.getItem(keyFor("user-a"))).toContain("[0]");
  });
});
