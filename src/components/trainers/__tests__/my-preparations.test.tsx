import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import MyPreparations from "@/components/trainers/MyPreparations";

/**
 * B-133: удаление карточки шло одним кликом по корзине, без подтверждения
 * и без отмены; B-132: карточка сохранялась без фотографии.
 */

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  remove: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  submit: vi.fn(),
  upload: vi.fn(),
}));

vi.mock("@/lib/content-api", () => ({
  listMyPreparations: mocks.list,
  deleteMyPreparation: mocks.remove,
  createMyPreparation: mocks.create,
  updateMyPreparation: mocks.update,
  submitMyPreparation: mocks.submit,
}));

vi.mock("@/lib/api", () => ({ uploadFile: mocks.upload }));

const CARD = {
  id: "prep-1",
  subject_slug: "histology",
  name: "Нейтрофил",
  organ: "Кровь",
  stain: "Гематоксилин-эозин",
  description: "Сегментированное ядро, мелкая зернистость.",
  image: "https://cdn.example/prep-1.jpg",
  image_expires_at: null,
  created_at: "2026-12-01T10:00:00Z",
  submission_status: "draft" as const,
  moderation_note: null,
  published_card_id: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockResolvedValue({ ok: true, data: { items: [CARD], count: 1 } });
  mocks.remove.mockResolvedValue({ ok: true, data: { deleted: true } });
  mocks.create.mockResolvedValue({ ok: true, data: { item: { submission_status: "draft" } } });
});

describe("Свои препараты: удаление (B-133)", () => {
  it("первый клик по корзине только спрашивает и ничего не удаляет", async () => {
    render(<MyPreparations subjectSlug="histology" />);
    await screen.findByText("Нейтрофил");

    fireEvent.click(screen.getByRole("button", { name: "Удалить Нейтрофил" }));

    expect(mocks.remove).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: /Удалить «Нейтрофил»\?/ })).toBeInTheDocument();
    expect(screen.getByText(/Вернуть карточку будет нельзя/)).toBeInTheDocument();
    expect(screen.getByText("Нейтрофил")).toBeInTheDocument();
  });

  it("«Отмена» закрывает подтверждение и оставляет карточку", async () => {
    render(<MyPreparations subjectSlug="histology" />);
    await screen.findByText("Нейтрофил");

    fireEvent.click(screen.getByRole("button", { name: "Удалить Нейтрофил" }));
    fireEvent.click(screen.getByRole("button", { name: "Отмена" }));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Удалить Нейтрофил" })).toBeInTheDocument();
  });

  it("второе подтверждение удаляет карточку через API", async () => {
    render(<MyPreparations subjectSlug="histology" />);
    await screen.findByText("Нейтрофил");

    fireEvent.click(screen.getByRole("button", { name: "Удалить Нейтрофил" }));
    fireEvent.click(screen.getByRole("button", { name: "Удалить" }));

    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith("prep-1"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Удалить Нейтрофил" })).toBeNull());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText(/«Нейтрофил» удалён/)).toBeInTheDocument();
  });
});

describe("Свои препараты: фото обязательно (B-132)", () => {
  it("карточка без фото и ссылки не сохраняется", async () => {
    render(<MyPreparations subjectSlug="histology" />);
    await screen.findByText("Нейтрофил");

    fireEvent.click(screen.getByRole("button", { name: /Добавить/ }));
    fireEvent.change(screen.getByPlaceholderText("Название препарата *"), { target: { value: "Моноцит" } });
    fireEvent.click(screen.getByRole("button", { name: /Сохранить препарат/ }));

    expect(mocks.create).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Нужен свой снимок с микроскопа");
  });

  it("ссылка на снимок проходит валидацию и карточка сохраняется", async () => {
    render(<MyPreparations subjectSlug="histology" />);
    await screen.findByText("Нейтрофил");

    fireEvent.click(screen.getByRole("button", { name: /Добавить/ }));
    fireEvent.change(screen.getByPlaceholderText("Название препарата *"), { target: { value: "Моноцит" } });
    fireEvent.change(screen.getByPlaceholderText(/Ссылка на фото/), {
      target: { value: "https://cdn.example/monocyte.jpg" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Сохранить препарат/ }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0][0]).toMatchObject({
      name: "Моноцит",
      image_url: "https://cdn.example/monocyte.jpg",
      subject_slug: "histology",
    });
  });

  it("нечитаемая ссылка отклоняется до запроса", async () => {
    render(<MyPreparations subjectSlug="histology" />);
    await screen.findByText("Нейтрофил");

    fireEvent.click(screen.getByRole("button", { name: /Добавить/ }));
    fireEvent.change(screen.getByPlaceholderText("Название препарата *"), { target: { value: "Моноцит" } });
    fireEvent.change(screen.getByPlaceholderText(/Ссылка на фото/), { target: { value: "моноцит.jpg" } });
    fireEvent.click(screen.getByRole("button", { name: /Сохранить препарат/ }));

    expect(mocks.create).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("должна начинаться с https://");
  });
});
