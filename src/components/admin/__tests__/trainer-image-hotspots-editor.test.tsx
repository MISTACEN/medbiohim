import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * П. 29: указатели на дополнительных снимках теперь ставятся из формы —
 * карточка → снимок → клик по структуре → подпись → сохранение через
 * PATCH /admin/trainer-cards/:id/images/:imageId.
 */

const api = vi.hoisted(() => ({
  adminListTrainerCards: vi.fn(async () => ({
    ok: true,
    data: { total: 1, items: [{ id: "feed-prep-1", name: "Кровь мазок", organ: "Кровь", images: 1 }] },
  })),
  adminGetTrainerCard: vi.fn(async () => ({
    ok: true,
    data: {
      item: {
        id: "feed-prep-1",
        name: "Кровь мазок",
        images: [
          { id: "11111111-1111-4111-8111-111111111111", caption: "Second shot", sort_order: 0, hotspots: [] },
        ],
      },
    },
  })),
  adminUpdateTrainerCardImage: vi.fn(async (_id: string, _imageId: string, payload: { hotspots: unknown[] }) => ({
    ok: true,
    data: { item: { hotspots: payload.hotspots } },
  })),
  getTrainerCardImageUrl: vi.fn(async () => "/media/extra.jpg"),
}));

vi.mock("@/lib/api", () => api);

import { TrainerImageHotspotsEditor } from "@/components/admin/TrainerImageHotspotsEditor";

const IMAGE_ID = "11111111-1111-4111-8111-111111111111";

describe("TrainerImageHotspotsEditor", () => {
  beforeEach(() => vi.clearAllMocks());

  it("ведёт от карточки к снимку, ставит указатель кликом и сохраняет подпись", async () => {
    render(<TrainerImageHotspotsEditor />);

    await waitFor(() => expect(api.adminListTrainerCards).toHaveBeenCalled());
    const cardSelect = await screen.findByLabelText("Карточка препарата");
    await waitFor(() => expect(screen.getByRole("option", { name: /Кровь мазок/ })).toBeInTheDocument());
    fireEvent.change(cardSelect, { target: { value: "feed-prep-1" } });

    const imageButton = await screen.findByRole("button", { name: /Second shot/ });
    fireEvent.click(imageButton);

    const stage = (await waitFor(() => {
      const node = document.querySelector("[data-hotspots-stage]");
      expect(node).not.toBeNull();
      return node as HTMLElement;
    })) as HTMLElement;
    await waitFor(() => expect(screen.getByAltText("Дополнительный снимок препарата")).toBeInTheDocument());

    stage.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    fireEvent.click(stage, { clientX: 50, clientY: 25 });

    const labelInput = await screen.findByLabelText("Подпись указателя 1");
    expect(screen.getByText("x 0.2500 · y 0.2500")).toBeInTheDocument();

    // Пустая подпись — ошибка до отправки, запрос не уходит.
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    expect(await screen.findByText(/пустая подпись/)).toBeInTheDocument();
    expect(api.adminUpdateTrainerCardImage).not.toHaveBeenCalled();

    fireEvent.change(labelInput, { target: { value: "Нейтрофил" } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => expect(api.adminUpdateTrainerCardImage).toHaveBeenCalled());
    expect(api.adminUpdateTrainerCardImage).toHaveBeenCalledWith("feed-prep-1", IMAGE_ID, {
      hotspots: [{ x: 0.25, y: 0.25, label: "Нейтрофил", structure: "" }],
    });
    expect(await screen.findByText("Сохранено указателей: 1")).toBeInTheDocument();
  });

  it("у карточки без дополнительных снимков честно сказано, где их добавить", async () => {
    api.adminGetTrainerCard.mockResolvedValueOnce({
      ok: true,
      data: { item: { id: "feed-prep-1", name: "Кровь мазок", images: [] } },
    });
    render(<TrainerImageHotspotsEditor />);

    const cardSelect = await screen.findByLabelText("Карточка препарата");
    await waitFor(() => expect(screen.getByRole("option", { name: /Кровь мазок/ })).toBeInTheDocument());
    fireEvent.change(cardSelect, { target: { value: "feed-prep-1" } });

    expect(await screen.findByText(/нет дополнительных снимков/)).toBeInTheDocument();
  });
});
