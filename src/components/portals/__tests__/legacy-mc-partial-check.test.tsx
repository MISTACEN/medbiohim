import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import LegacyMCTests from "../LegacyMCTests";

/**
 * Аудит мобильного интерфейса 09.12: в легаси-ленте «Проверить» была одна на весь
 * банк и включалась только после ответа на ВСЕ вопросы (`answeredCount <
 * scored.length`). На телефоне это означало: ответил на 1 из 50 — вердикта нет,
 * кнопка заблокирована, узнать «правильно ли» нельзя, пока не пройдёшь всё.
 * Теперь проверка идёт по вопросу: свой вердикт сразу, остальные — как ответишь.
 */
const index = [
  { id: "chem-book-test", title: "Органика — банк", subject: "Химия", subjectId: "chemistry", topic: "1.1", count: 2 },
];

const bank = {
  id: "chem-book-test",
  title: "Органика — банк",
  questions: [
    { id: "Q1", text: "Первый вопрос", kind: "choice", options: ["верный", "неверный"], correct: 0 },
    { id: "Q2", text: "Второй вопрос", kind: "choice", options: ["верный", "неверный"], correct: 1 },
  ],
};

vi.mock("@/lib/portalContent", () => ({
  loadMcIndex: async () => ({ tests: index }),
  loadMcTest: async () => bank,
}));

describe("LegacyMCTests: проверка по вопросу", () => {
  it("вердикт по одному вопросу не требует ответов на остальные", async () => {
    render(<LegacyMCTests subjectIds={["chemistry"]} initialTestId="chem-book-test" />);
    await waitFor(() => expect(screen.getByText(/Первый вопрос/)).toBeTruthy());
    expect(screen.getByText(/Отвечено 0 из 2/)).toBeTruthy();

    // Отвечаем только на первый и проверяем именно его.
    fireEvent.click(screen.getAllByText("верный")[0]);
    expect(screen.getByText(/Отвечено 1 из 2/)).toBeTruthy();
    expect(screen.getByText(/проверено 0/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Проверить" }));

    await waitFor(() => expect(screen.getByText(/проверено 1/)).toBeTruthy());
    expect(screen.getByText(/верно 1/)).toBeTruthy();
    // Второй вопрос остался нетронутым: ответ на него не требуется.
    expect(screen.getByText(/Отвечено 1 из 2/)).toBeTruthy();
  });

  it("«Проверить отвеченные» закрывает все данные ответы разом, «Пройти заново» очищает", async () => {
    render(<LegacyMCTests subjectIds={["chemistry"]} initialTestId="chem-book-test" />);
    await waitFor(() => expect(screen.getByText(/Первый вопрос/)).toBeTruthy());

    fireEvent.click(screen.getAllByText("верный")[0]);
    fireEvent.click(screen.getAllByText("неверный")[1]);
    expect(screen.getByText(/Отвечено 2 из 2/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Проверить отвеченные" }));
    await waitFor(() => expect(screen.getByText(/проверено 2/)).toBeTruthy());
    // Оба ответа верные: у Q1 правильный индекс 0, у Q2 — 1.
    expect(screen.getByText(/верно 2/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Пройти заново" }));
    await waitFor(() => expect(screen.getByText(/Отвечено 0 из 2/)).toBeTruthy());
    expect(screen.getByText(/проверено 0/)).toBeTruthy();
  });
});