import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * B-135: переключатель «Общие / Мои» не сообщал состояние скринридеру.
 * Теперь кнопки несут aria-pressed, а смена области перезапрашивает деку.
 */

const state = vi.hoisted(() => ({
  summary: { due: 1, learning: 0, total: 1, new_available: 0, subjects: [] },
  cards: [
    { id: "c-1", front: "Вопрос 1", back: "Ответ 1", subject: "Гистология", subject_slug: "histology", topic: "", source: "bank", ease: 2.5, interval: 1, reps: 1, due_at: 0, due_in_hours: 1 },
  ],
  due: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/features-api", () => ({
  srsSummary: async () => ({ ok: true, data: state.summary, requestId: "r" }),
  srsDue: (...args: unknown[]) => state.due(...args),
  srsEnsure: async () => ({ ok: true, data: { added: 0, total: 0 }, requestId: "r" }),
  srsAddCard: async () => ({ ok: true, data: {}, requestId: "r" }),
  srsAddTrainerCards: async () => ({ ok: true, data: { added: 0 }, requestId: "r" }),
  srsDeleteCard: async () => ({ ok: true, data: { deleted: true }, requestId: "r" }),
}));

vi.mock("@/lib/offline", () => ({
  submitOrQueue: async () => ({ ok: true, data: {}, requestId: "r" }),
  isQueuedResponse: () => false,
  pendingWrites: async () => 0,
}));

import { SrsReview } from "../SrsReview";

beforeEach(() => {
  state.due.mockReset().mockResolvedValue({ ok: true, data: { items: state.cards, count: 1 }, requestId: "r" });
});

describe("SrsReview: переключатель источника", () => {
  it("«Общие / Мои» несут aria-pressed и меняют выбор", async () => {
    render(<SrsReview />);
    const shared = await screen.findByRole("button", { name: "Общие" });
    const personal = screen.getByRole("button", { name: "Мои" });

    expect(shared).toHaveAttribute("aria-pressed", "true");
    expect(personal).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(personal);

    // Смена области перезапрашивает деку, поэтому кнопки берём заново после
    // того, как отработал refresh.
    await waitFor(() => expect(state.due).toHaveBeenCalledWith(25, undefined, undefined, "personal"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Мои" })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByRole("button", { name: "Общие" })).toHaveAttribute("aria-pressed", "false");
  });

  it("меню карточки есть только у личных карточек", async () => {
    render(<SrsReview />);
    await screen.findByText("Вопрос 1");
    expect(screen.queryByRole("button", { name: "Действия с карточкой" })).toBeNull();
  });
});
