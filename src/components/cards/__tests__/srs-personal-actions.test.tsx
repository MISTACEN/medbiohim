import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * B-134: у личной карточки был только «Показать ответ» — её нельзя было ни
 * исправить, ни удалить. Меню «Редактировать / Удалить» и инлайн-подтверждение
 * удаления живут в SrsReview в режиме scope=personal.
 */

const state = vi.hoisted(() => {
  const cards = [
    { id: "c-1", front: "Вопрос 1", back: "Ответ 1", subject: "Гистология", subject_slug: "histology", topic: "", source: "personal", ease: 2.5, interval: 0, reps: 0, due_at: 0, due_in_hours: 0 },
    { id: "c-2", front: "Вопрос 2", back: "Ответ 2", subject: "Гистология", subject_slug: "histology", topic: "", source: "personal", ease: 2.5, interval: 0, reps: 0, due_at: 0, due_in_hours: 0 },
  ];
  return {
    cards,
    summary: { due: 2, learning: 0, total: 2, new_available: 0, subjects: [] },
    addCard: vi.fn(),
    deleteCard: vi.fn(),
  };
});

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("scope=personal"),
}));

vi.mock("@/lib/features-api", () => ({
  srsSummary: async () => ({ ok: true, data: state.summary, requestId: "r" }),
  srsDue: async () => ({ ok: true, data: { items: state.cards, count: state.cards.length }, requestId: "r" }),
  srsEnsure: async () => ({ ok: true, data: { added: 0, total: 0 }, requestId: "r" }),
  srsAddCard: (...args: unknown[]) => state.addCard(...args),
  srsAddTrainerCards: async () => ({ ok: true, data: { added: 0 }, requestId: "r" }),
  srsDeleteCard: (...args: unknown[]) => state.deleteCard(...args),
}));

vi.mock("@/lib/offline", () => ({
  submitOrQueue: async () => ({ ok: true, data: {}, requestId: "r" }),
  isQueuedResponse: () => false,
  pendingWrites: async () => 0,
}));

import { SrsReview } from "../SrsReview";

async function openCardMenu() {
  const button = await screen.findByRole("button", { name: "Действия с карточкой" });
  fireEvent.click(button);
  return button;
}

beforeEach(() => {
  state.addCard.mockReset().mockResolvedValue({
    ok: true,
    data: { card: { ...state.cards[0], id: "c-1b", front: "Вопрос 1 (правка)", back: "Ответ 1 (правка)" } },
    requestId: "r",
  });
  state.deleteCard.mockReset().mockResolvedValue({ ok: true, data: { deleted: true }, requestId: "r" });
});

describe("SrsReview: личная карточка в меню", () => {
  it("меню раскрывается и сообщает состояние через aria-expanded", async () => {
    render(<SrsReview />);
    const button = await screen.findByRole("button", { name: "Действия с карточкой" });

    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("aria-controls", "srs-card-menu");

    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: /Редактировать/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Удалить/ })).toBeInTheDocument();
  });

  it("«Редактировать» правит текст карточки и сохраняет новую версию", async () => {
    render(<SrsReview />);
    await screen.findByText("Вопрос 1");
    await openCardMenu();
    fireEvent.click(screen.getByRole("button", { name: /Редактировать/ }));

    const front = screen.getByLabelText("Вопрос") as HTMLTextAreaElement;
    expect(front.value).toBe("Вопрос 1");

    fireEvent.change(front, { target: { value: "Вопрос 1 (правка)" } });
    fireEvent.change(screen.getByLabelText("Ответ"), { target: { value: "Ответ 1 (правка)" } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => expect(state.addCard).toHaveBeenCalledTimes(1));
    expect(state.addCard.mock.calls[0][0]).toMatchObject({
      front: "Вопрос 1 (правка)",
      back: "Ответ 1 (правка)",
      subject_slug: "histology",
    });
    await waitFor(() => expect(state.deleteCard).toHaveBeenCalledWith("c-1"));
    await screen.findByText(/Карточка сохранена/);
    // Правка остаётся на месте: карточка показывает новую версию, а не первую из деки.
    await waitFor(() => expect(screen.getByText("Вопрос 1 (правка)")).toBeInTheDocument());
  });

  it("«Удалить» спрашивает подтверждение и только потом удаляет", async () => {
    render(<SrsReview />);
    await screen.findByText("Вопрос 1");
    await openCardMenu();
    fireEvent.click(screen.getByRole("button", { name: /Удалить/ }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Вопрос 1");
    expect(state.deleteCard).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Удалить" }));
    await waitFor(() => expect(state.deleteCard).toHaveBeenCalledWith("c-1"));
    await screen.findByText(/Карточка удалена/);
    await waitFor(() => expect(screen.getByText("Вопрос 2")).toBeInTheDocument());
  });

  it("«Отмена» в подтверждении оставляет карточку", async () => {
    render(<SrsReview />);
    await screen.findByText("Вопрос 1");
    await openCardMenu();
    fireEvent.click(screen.getByRole("button", { name: /Удалить/ }));
    await screen.findByRole("alertdialog");

    fireEvent.click(screen.getByRole("button", { name: "Отмена" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(state.deleteCard).not.toHaveBeenCalled();
    expect(screen.getByText("Вопрос 1")).toBeInTheDocument();
  });
});
