import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * B-233: оценка SRS уходила напрямую в сеть — при обрыве связи ответ терялся.
 * Теперь оценка идёт через офлайн-очередь: ответ сохраняется на устройстве,
 * пользователь видит состояние, карточка перелистывается.
 */

const state = vi.hoisted(() => ({
  summary: { due: 2, learning: 0, total: 2, new_available: 0, subjects: [] },
  cards: [
    { id: "c-1", front: "Вопрос 1", back: "Ответ 1", subject: "Гистология", subject_slug: "histology", topic: "", source: "personal", ease: 2.5, interval: 0, reps: 0, due_at: 0, due_in_hours: 0 },
    { id: "c-2", front: "Вопрос 2", back: "Ответ 2", subject: "Гистология", subject_slug: "histology", topic: "", source: "personal", ease: 2.5, interval: 0, reps: 0, due_at: 0, due_in_hours: 0 },
  ],
  pending: 0,
  submit: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("scope=personal"),
}));

vi.mock("@/lib/features-api", () => ({
  srsSummary: async () => ({ ok: true, data: state.summary, requestId: "r" }),
  srsDue: async () => ({ ok: true, data: { items: state.cards, count: state.cards.length }, requestId: "r" }),
  srsEnsure: async () => ({ ok: true, data: { added: 0, total: 0 }, requestId: "r" }),
  srsAddCard: async () => ({ ok: true, data: {}, requestId: "r" }),
  srsAddTrainerCards: async () => ({ ok: true, data: { added: 0 }, requestId: "r" }),
  srsDeleteCard: async () => ({ ok: true, data: { deleted: true }, requestId: "r" }),
}));

vi.mock("@/lib/offline", () => ({
  submitOrQueue: (...args: unknown[]) => state.submit(...args),
  isQueuedResponse: (value: unknown) => Boolean(value && typeof value === "object" && (value as { queued?: boolean }).queued === true),
  pendingWrites: async () => state.pending,
}));

import { SrsReview } from "../SrsReview";

beforeEach(() => {
  state.pending = 0;
  state.submit.mockReset().mockImplementation(async () => {
    state.pending = 1;
    return { ok: true, data: { queued: true }, requestId: "offline" };
  });
});

describe("SrsReview: офлайн-очередь", () => {
  it("оценка при обрыве связи попадает в очередь и показывает состояние", async () => {
    render(<SrsReview />);
    await screen.findByText("Вопрос 1");
    fireEvent.click(screen.getByRole("button", { name: /Показать ответ/ }));
    fireEvent.click(screen.getByRole("button", { name: /Хорошо/ }));

    // Оценка ушла в очередь именно через офлайн-слой, а не напрямую.
    await waitFor(() => expect(state.submit).toHaveBeenCalledWith("/srs/review", { card_id: "c-1", rating: 3 }));

    await screen.findByText(/Нет сети — ответ сохранён в очередь/);
    await waitFor(() =>
      expect(screen.getAllByRole("status").some((node) => (node.textContent || "").includes("Ждут сети: 1"))).toBe(true),
    );

    // Карточка перелистывается: ответ уже сохранён, ждать сеть не нужно.
    await waitFor(() => expect(screen.getByText("Вопрос 2")).toBeInTheDocument());
    const nextCard = screen.getByRole("button", { name: /Вопрос 2/ });
    await waitFor(() => expect(document.activeElement).toBe(nextCard));
  });
});
