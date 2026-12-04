import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * «Только трудные»: переключатель режима, счётчик «N из M» и сохранение
 * оценки внутри режима. Оценки идут тем же путём, что и в обычной очереди
 * (`/srs/review`), — режим меняет только выборку, а не алгоритм SM-2.
 */

const state = vi.hoisted(() => ({
  summary: { due: 1, learning: 0, total: 3, new_available: 0, subjects: [] },
  regular: [
    { id: "c-1", front: "Вопрос 1", back: "Ответ 1", subject: "Гистология", subject_slug: "histology", topic: "", source: "bank", ease: 2.5, interval: 10, reps: 3, due_at: 0, due_in_hours: 1 },
  ],
  hardCards: [
    { id: "h-1", front: "Трудный вопрос", back: "Трудный ответ", subject: "Гистология", subject_slug: "histology", topic: "", source: "bank", ease: 1.5, interval: 1, reps: 0, due_at: 0, due_in_hours: 1 },
  ],
  hardEmpty: false,
  due: vi.fn(),
  submit: vi.fn(),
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
  submitOrQueue: (...args: unknown[]) => state.submit(...args),
  isQueuedResponse: () => false,
  pendingWrites: async () => 0,
}));

import { SrsReview } from "../SrsReview";

beforeEach(() => {
  state.hardEmpty = false;
  state.submit.mockReset().mockResolvedValue({ ok: true, data: {}, requestId: "r" });
  state.due.mockReset().mockImplementation(async (...args: unknown[]) => {
    const mode = args[4];
    if (mode === "hard") {
      return {
        ok: true,
        data: {
          items: state.hardEmpty ? [] : state.hardCards,
          count: state.hardEmpty ? 0 : 1,
          mode: "hard",
          hard: { count: state.hardEmpty ? 0 : 1, total: 3 },
        },
        requestId: "r",
      };
    }
    return {
      ok: true,
      data: { items: state.regular, count: 1, mode: "regular", hard: { count: 1, total: 3 } },
      requestId: "r",
    };
  });
});

describe("SrsReview: режим «только трудные»", () => {
  it("переключатель включает выборку mode=hard и показывает счётчик", async () => {
    render(<SrsReview />);
    const toggle = await screen.findByRole("button", { name: "Только трудные" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Трудных 1 из 3")).toBeInTheDocument();

    fireEvent.click(toggle);

    await waitFor(() => expect(state.due).toHaveBeenCalledWith(25, undefined, undefined, "shared", "hard"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Только трудные" })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByText("Трудных 1 из 3")).toBeInTheDocument();
    expect(await screen.findByText("Трудный вопрос")).toBeInTheDocument();
  });

  it("оценка в режиме трудных уходит на /srs/review и листает очередь", async () => {
    render(<SrsReview />);
    fireEvent.click(await screen.findByRole("button", { name: "Только трудные" }));
    await screen.findByText("Трудный вопрос");

    fireEvent.click(screen.getByRole("button", { name: /Показать ответ/ }));
    fireEvent.click(screen.getByRole("button", { name: /Хорошо/ }));

    await waitFor(() =>
      expect(state.submit).toHaveBeenCalledWith("/srs/review", { card_id: "h-1", rating: 3 }),
    );
    // Очередь опустела — режим перезапрашивает выборку, а не сбрасывает его.
    await waitFor(() => expect(state.due).toHaveBeenLastCalledWith(25, undefined, undefined, "shared", "hard"));
  });

  it("пустая выборка говорит «Трудных нет — обычная очередь» и возвращает обычный режим", async () => {
    state.hardEmpty = true;
    render(<SrsReview />);
    fireEvent.click(await screen.findByRole("button", { name: "Только трудные" }));

    expect(await screen.findByText("Трудных нет — обычная очередь")).toBeInTheDocument();
    expect(screen.getByText("Трудных 0 из 3")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Показать обычную очередь" }));

    await waitFor(() => expect(state.due).toHaveBeenLastCalledWith(25, undefined, undefined, "shared"));
    expect(await screen.findByText("Вопрос 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Только трудные" })).toHaveAttribute("aria-pressed", "false");
  });
});
