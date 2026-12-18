import { fireEvent, render, screen, waitFor } from "@testing-library/react";
// @ts-expect-error — у пакета нет "types" в exports, но типы лежат рядом (dist/index.d.ts).
import { computeAccessibleName } from "dom-accessibility-api";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * B-042: на /cards — вкладки, повторение и паки — у каждой ссылки и кнопки
 * есть доступное имя, а декоративные иконки скрыты от скринридера.
 */

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
}));

const state = vi.hoisted(() => ({
  cards: [
    {
      id: "c-1",
      front: "Что такое энтальпия?",
      back: "Теплосодержание системы",
      subject: "Химия",
      subject_slug: "chemistry",
      topic: "",
      source: "personal",
      ease: 2.5,
      interval: 0,
      reps: 0,
      due_at: 0,
      due_in_hours: 0,
    },
  ],
  packs: [
    {
      id: "p-1",
      title: "ЦНС",
      description: "Нейроны и синапсы",
      subject_slug: "histology",
      source: "user",
      is_published: false,
      mine: true,
      owner_name: null,
      card_count: 12,
    },
  ],
}));

vi.mock("@/lib/features-api", () => ({
  srsSummary: async () => ({
    ok: true,
    data: { due: 1, learning: 0, total: 1, new_available: 0, subjects: [] },
    requestId: "r",
  }),
  srsDue: async () => ({ ok: true, data: { items: state.cards, count: state.cards.length }, requestId: "r" }),
  srsEnsure: async () => ({ ok: true, data: { added: 0, total: 0 }, requestId: "r" }),
  srsAddCard: async () => ({ ok: true, data: { card: state.cards[0] }, requestId: "r" }),
  srsAddTrainerCards: async () => ({ ok: true, data: { added: 0 }, requestId: "r" }),
  srsDeleteCard: async () => ({ ok: true, data: { deleted: true }, requestId: "r" }),
  cardPacksMine: async () => ({ ok: true, data: { items: state.packs }, requestId: "r" }),
  cardPacksShared: async () => ({ ok: true, data: { items: [] }, requestId: "r" }),
  cardPack: async () => ({
    ok: true,
    data: { pack: state.packs[0], items: [{ id: "i-1", front: "Вопрос", back: "Ответ", order_index: 0 }] },
    requestId: "r",
  }),
  cardPackCreate: async () => ({ ok: true, data: { pack: { id: "p-2" }, card_count: 1 }, requestId: "r" }),
  cardPackPatch: async () => ({ ok: true, data: {}, requestId: "r" }),
  cardPackDelete: async () => ({ ok: true, data: {}, requestId: "r" }),
  cardPackAiGenerate: async () => ({ ok: false, error: { code: "AI", message: "нет" } }),
  cardPackImport: async () => ({ ok: true, data: {}, requestId: "r" }),
}));

vi.mock("@/lib/offline", () => ({
  submitOrQueue: async () => ({ ok: true, data: {}, requestId: "r" }),
  isQueuedResponse: () => false,
  pendingWrites: async () => 0,
  flushOutbox: async () => {},
  outboxAvailable: false,
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  uploadCardPhoto: async () => ({ ok: false }),
  cardPhotoUrl: () => "",
}));

import CardsPage from "@/app/cards/page";

function expectNamedControls(container: HTMLElement) {
  const controls = Array.from(
    container.querySelectorAll<HTMLElement>('a[href], button, [role="button"], [role="tab"]'),
  );
  expect(controls.length).toBeGreaterThan(0);

  const unnamed = controls
    .filter((control) => !computeAccessibleName(control).trim())
    .map((control) => control.outerHTML.slice(0, 160));
  expect(unnamed).toEqual([]);

  const exposedIcons = controls.flatMap((control) =>
    Array.from(control.querySelectorAll("svg")).filter(
      (icon) => icon.getAttribute("aria-hidden") !== "true",
    ),
  );
  expect(exposedIcons).toHaveLength(0);
}

beforeEach(() => {
  // Каждая вкладка монтируется заново: имя и иконки проверяются на всех трёх.
});

describe("B-042: доступные имена на /cards", () => {
  it("вкладки называют раздел, иконки вкладок скрыты", async () => {
    const { container } = render(<CardsPage />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Повторение/ })).toBeInTheDocument();
    });
    // Переключатель раздела — обычная кнопка-переключатель, а не role=tab без tabpanel.
    expect(screen.getByRole("button", { name: /Повторение/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("tab")).toBeNull();
    expectNamedControls(container);
  });

  it("повторение, паки и мастерская не оставляют безымянных кнопок", async () => {
    const { container } = render(<CardsPage />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Повторение/ })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Мои паки/ }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Новый пак/ })).toBeInTheDocument();
    });
    expectNamedControls(container);

    fireEvent.click(screen.getByRole("button", { name: /Мастерская/ }));
    await waitFor(() => {
      expect(screen.getByText(/Опубликованных паков пока нет/)).toBeInTheDocument();
    });
    expectNamedControls(container);
  });

  it("у удаления пака и черновой карточки имя называет объект", async () => {
    const { container } = render(<CardsPage />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Мои паки/ })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Мои паки/ }));

    const removePack = await screen.findByRole("button", { name: "Удалить пак: ЦНС" });
    expect(removePack).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Новый пак/ }));
    const addCard = await screen.findByRole("button", { name: /\+ карточка/ });
    fireEvent.click(addCard);

    const removeFirst = await screen.findByRole("button", { name: "Удалить карточку 1" });
    expect(removeFirst).toBeInTheDocument();
    expectNamedControls(container);
  });
});
