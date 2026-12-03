import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * B-234: после оценки SRS-карточки фокус уходил на `document.body` — кнопки
 * рейтинга исчезали вместе с ответом, и клавиатурный пользователь терял место.
 *
 * Оценка идёт через офлайн-слой (B-233), поэтому мок подменяет `submitOrQueue`,
 * а не `srsReview`.
 */

const state = vi.hoisted(() => ({
  summary: { due: 2, learning: 0, total: 2, new_available: 0, subjects: [] },
  cards: [
    { id: "c-1", front: "Вопрос 1", back: "Ответ 1", subject: "Гистология", subject_slug: "histology", topic: "", source: "", ease: 2.5, interval: 1, reps: 1, due_at: 0, due_in_hours: 1 },
    { id: "c-2", front: "Вопрос 2", back: "Ответ 2", subject: "Гистология", subject_slug: "histology", topic: "", source: "", ease: 2.5, interval: 1, reps: 1, due_at: 0, due_in_hours: 1 },
  ],
  submit: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/features-api", () => ({
  srsSummary: async () => ({ ok: true, data: state.summary, requestId: "r" }),
  srsDue: async () => ({ ok: true, data: { items: state.cards }, requestId: "r" }),
  srsEnsure: async () => ({ ok: true, data: { added: 0, total: 0 }, requestId: "r" }),
  srsAddCard: async () => ({ ok: true, data: {}, requestId: "r" }),
  srsAddTrainerCards: async () => ({ ok: true, data: { added: 0 }, requestId: "r" }),
  srsDeleteCard: async () => ({ ok: true, data: { deleted: true }, requestId: "r" }),
}));

vi.mock("@/lib/offline", () => ({
  submitOrQueue: (...args: unknown[]) => state.submit(...args),
  isQueuedResponse: () => false,
  pendingWrites: async () => 0,
}));

import { SrsReview } from "../SrsReview";

describe("SrsReview: фокус после оценки", () => {
  it("переходит на следующую карточку, а не на document.body", async () => {
    state.submit.mockResolvedValue({ ok: true, data: { card: state.cards[0], summary: state.summary }, requestId: "r" });
    render(<SrsReview />);

    await screen.findByText("Вопрос 1");
    fireEvent.click(screen.getByRole("button", { name: /Показать ответ/ }));
    fireEvent.click(screen.getByRole("button", { name: /Хорошо/ }));

    await waitFor(() => expect(screen.getByText("Вопрос 2")).toBeInTheDocument());
    const nextCard = screen.getByRole("button", { name: /Вопрос 2/ });
    await waitFor(() => expect(document.activeElement).toBe(nextCard));
    expect(document.activeElement).not.toBe(document.body);
  });

  it("после отклонённой оценки фокус не перескакивает", async () => {
    // 4xx повторять бессмысленно: офлайн-слой возвращает ошибку как есть.
    state.submit.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND", message: "Карточка не найдена" }, requestId: "r" });
    render(<SrsReview />);

    await screen.findByText("Вопрос 1");
    fireEvent.click(screen.getByRole("button", { name: /Показать ответ/ }));
    const rating = screen.getByRole("button", { name: /Хорошо/ });
    rating.focus();
    fireEvent.click(rating);

    await waitFor(() => expect(screen.getByText(/Карточка не найдена/)).toBeInTheDocument());
    expect(document.activeElement).toBe(rating);
    // Карточка осталась той же и всё ещё открыта на ответе.
    expect(screen.getByText("Ответ 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Хорошо/ })).toBeInTheDocument();
  });
});
