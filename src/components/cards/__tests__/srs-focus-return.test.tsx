import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * У-110 (B-232/B-233/B-234): SRS — CTA над нижним меню, оценка через
 * офлайн-очередь и возврат фокуса. Здесь два края возврата фокуса:
 *  - после оценки последней карточки фокус встаёт на CTA «Набрать колоду»;
 *  - после «Отмены» правки фокус возвращается на карточку, а не в body.
 */

const state = vi.hoisted(() => ({
  summary: { due: 1, learning: 0, total: 1, new_available: 0, subjects: [] },
  cards: [
    { id: "c-1", front: "Вопрос 1", back: "Ответ 1", subject: "Гистология", subject_slug: "histology", topic: "", source: "personal", ease: 2.5, interval: 1, reps: 1, due_at: 0, due_in_hours: 1 },
  ] as Array<Record<string, unknown>>,
  scope: "shared",
  submit: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.scope === "personal" ? "scope=personal" : ""),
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

const CARD = {
  id: "c-1", front: "Вопрос 1", back: "Ответ 1", subject: "Гистология", subject_slug: "histology",
  topic: "", source: "personal", ease: 2.5, interval: 1, reps: 1, due_at: 0, due_in_hours: 1,
};

describe("У-110: возврат фокуса в SRS", () => {
  it("после оценки последней карточки фокус — на CTA «Набрать колоду»", async () => {
    state.scope = "shared";
    state.cards = [CARD];
    state.summary = { due: 1, learning: 0, total: 1, new_available: 0, subjects: [] };
    state.submit.mockReset().mockImplementation(async () => {
      state.cards = [];
      return { ok: true, data: { card: CARD, summary: state.summary }, requestId: "r" };
    });

    render(<SrsReview />);
    await screen.findByText("Вопрос 1");
    fireEvent.click(screen.getByRole("button", { name: /Показать ответ/ }));
    fireEvent.click(screen.getByRole("button", { name: /Хорошо/ }));

    const cta = await screen.findByRole("button", { name: "Набрать колоду" });
    await waitFor(() => expect(document.activeElement).toBe(cta));
  });

  it("после «Отмены» правки фокус возвращается на карточку", async () => {
    state.scope = "personal";
    state.cards = [CARD];
    render(<SrsReview />);
    await screen.findByText("Вопрос 1");

    fireEvent.click(screen.getByRole("button", { name: "Действия с карточкой" }));
    fireEvent.click(screen.getByRole("button", { name: /Редактировать/ }));
    expect(screen.getByLabelText("Вопрос")).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Отмена" }));
    const card = await screen.findByRole("button", { name: /Вопрос 1/ });
    await waitFor(() => expect(document.activeElement).toBe(card));
    expect(document.activeElement).not.toBe(document.body);
  });
});
