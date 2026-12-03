import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import BloodPreparationTrainer from "@/components/trainers/BloodPreparationTrainer";

/**
 * B-127: «Показать разбор» был активен до ответа (эталон открывался в один
 * клик), а счёт «N/5» не говорил, каких критериев не хватило.
 */

vi.mock("@/lib/api", () => ({
  getTrainerImageUrl: vi.fn(async () => null),
  retryTrainerImage: vi.fn(async () => null),
}));

vi.mock("@/components/media/ImageLightbox", () => ({
  ImageLightbox: ({ src, alt }: { src: string; alt: string }) => <div role="img" aria-label={alt} data-src={src} />,
}));

/** Вторая карточка сборника — сравнительный препарат с пятью критериями. */
function openCompareCard() {
  fireEvent.click(screen.getByRole("button", { name: /Следующий препарат/ }));
  expect(screen.getByRole("heading", { name: "Эозинофил + нейтрофил: сравнение" })).toBeInTheDocument();
}

describe("Микропрепараты крови: эталон после ответа (B-127)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("до проверки разбор закрыт и «Проверить» без ответа не работает", () => {
    render(<BloodPreparationTrainer />);

    expect(screen.getByRole("button", { name: /Разбор после проверки/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Проверить/ })).toBeDisabled();
    expect(screen.queryByText(/Как определить:/)).toBeNull();
  });

  it("после ответа и проверки разбор открывается", () => {
    render(<BloodPreparationTrainer />);
    openCompareCard();

    const textarea = screen.getByPlaceholderText(/Опиши, что видишь/);
    fireEvent.change(textarea, { target: { value: "Эозинофил крупнее, у него 2 сегмента ядра" } });

    const check = screen.getByRole("button", { name: /Проверить/ });
    expect(check).toBeEnabled();
    // Ответ введён, но проверки ещё не было — эталон по-прежнему закрыт.
    expect(screen.getByRole("button", { name: /Разбор после проверки/ })).toBeDisabled();

    fireEvent.click(check);

    const guide = screen.getByRole("button", { name: /Показать разбор/ });
    expect(guide).toBeEnabled();
    expect(screen.queryByText(/Как определить:/)).toBeNull();

    fireEvent.click(guide);
    expect(screen.getByText(/Как определить:/)).toBeInTheDocument();
  });

  it("счёт сопровождается списком ненайденных критериев", () => {
    render(<BloodPreparationTrainer />);
    openCompareCard();

    fireEvent.change(screen.getByPlaceholderText(/Опиши, что видишь/), {
      target: { value: "Эозинофил крупнее, у него 2 сегмента ядра" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Проверить/ }));

    expect(screen.getByText("2 / 5")).toBeInTheDocument();
    expect(screen.getByText("Не названо:")).toBeInTheDocument();
    expect(screen.getByText("крупные яркие оксифильные гранулы")).toBeInTheDocument();
    expect(screen.getByText("3–5 сегментов")).toBeInTheDocument();
    expect(screen.getByText("нейтрофил")).toBeInTheDocument();
  });

  it("все критерии названы — список пропусков не рисуется", () => {
    render(<BloodPreparationTrainer />);
    openCompareCard();

    fireEvent.change(screen.getByPlaceholderText(/Опиши, что видишь/), {
      target: { value: "Эозинофил с 2 сегмента и крупные яркие оксифильные гранулы; нейтрофил с 3–5 сегментов" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Проверить/ }));

    expect(screen.getByText("5 / 5")).toBeInTheDocument();
    expect(screen.queryByText("Не названо:")).toBeNull();
    expect(screen.getByText("Все ключевые признаки названы.")).toBeInTheDocument();
  });
});
