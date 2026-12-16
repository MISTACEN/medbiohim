import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/** У-798: личная карточка умеет сохранять ссылку на источник. */
const srsAddCard = vi.fn();
vi.mock("@/lib/features-api", () => ({ srsAddCard: (...a: unknown[]) => srsAddCard(...a) }));
vi.mock("@/lib/errors", () => ({ describeApiError: (e: unknown) => "ошибка: " + JSON.stringify(e) }));

import { SrsPersonalCardForm } from "@/components/cards/SrsPersonalCardForm";

describe("SrsPersonalCardForm — ссылка на источник", () => {
  beforeEach(() => {
    srsAddCard.mockReset();
    srsAddCard.mockResolvedValue({ ok: true, data: { card: {} } });
  });

  it("передаёт source_href, если он заполнен, и очищает форму после сохранения", async () => {
    const onAdded = vi.fn();
    render(<SrsPersonalCardForm subjectSlug="fiziologiya" onAdded={onAdded} onError={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("Вопрос / термин"), { target: { value: "Гемостаз" } });
    fireEvent.change(screen.getByPlaceholderText("Ответ / определение"), { target: { value: "Свёртывание крови" } });
    fireEvent.change(screen.getByTestId("srs-personal-source"), { target: { value: "/lectures/physio-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Добавить карточку" }));
    await waitFor(() => expect(srsAddCard).toHaveBeenCalledWith({
      front: "Гемостаз",
      back: "Свёртывание крови",
      subject_slug: "fiziologiya",
      source_href: "/lectures/physio-01",
    }));
    await waitFor(() => expect(onAdded).toHaveBeenCalled());
    expect((screen.getByTestId("srs-personal-source") as HTMLInputElement).value).toBe("");
  });

  it("без ссылки не отправляет поле source_href", async () => {
    render(<SrsPersonalCardForm onAdded={vi.fn()} onError={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("Вопрос / термин"), { target: { value: "Термин" } });
    fireEvent.click(screen.getByRole("button", { name: "Добавить карточку" }));
    await waitFor(() => expect(srsAddCard).toHaveBeenCalled());
    expect("source_href" in srsAddCard.mock.calls[0][0]).toBe(false);
  });

  it("ошибку сервера отдаёт наружу, форму не чистит", async () => {
    srsAddCard.mockResolvedValue({ ok: false, error: { code: "VALIDATION_ERROR" } });
    const onError = vi.fn();
    const onAdded = vi.fn();
    render(<SrsPersonalCardForm onAdded={onAdded} onError={onError} />);
    fireEvent.change(screen.getByPlaceholderText("Вопрос / термин"), { target: { value: "Термин" } });
    fireEvent.change(screen.getByTestId("srs-personal-source"), { target: { value: "https://bad" } });
    fireEvent.click(screen.getByRole("button", { name: "Добавить карточку" }));
    await waitFor(() => expect(onError).toHaveBeenCalled());
    expect(onAdded).not.toHaveBeenCalled();
    expect((screen.getByTestId("srs-personal-source") as HTMLInputElement).value).toBe("https://bad");
  });
});
