import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import LegacyMCTests from "../LegacyMCTests";

/**
 * 36 заданий «установите соответствие» перенесены без вариантов: в методичке список
 * А–Д был картинкой, в банке остался только буквенный ключ. Отвечать нечем, поэтому
 * вопрос должен быть помечен (needsFigure), а не выглядеть обычным заданием.
 */
const index = [
  { id: "chem-test-figure", title: "Тест с рисунком", subject: "Химия", subjectId: "chemistry", topic: "1.1", count: 2 },
];
const bank = {
  id: "chem-test-figure",
  title: "Тест с рисунком",
  questions: [
    {
      id: "F-1",
      kind: "text",
      text: "Установите соответствие. Окончание: 6) -аль; 7) -оат. Класс соединений:",
      options: [],
      answer: "6 — В; 7 — Д",
      needsFigure: true,
    },
    { id: "F-2", text: "Обычный вопрос с вариантами", kind: "choice", options: ["а", "б"], correct: 0 },
  ],
};

vi.mock("@/lib/portalContent", () => ({
  loadMcIndex: async () => ({ tests: index }),
  loadMcTest: async () => bank,
}));

describe("LegacyMCTests: вопросы-картинки", () => {
  it("показывает пометку вместо пустого списка вариантов", async () => {
    render(<LegacyMCTests subjectIds={["chemistry"]} initialTestId="chem-test-figure" />);
    await waitFor(() => expect(screen.getByText(/Установите соответствие/)).toBeTruthy());
    expect(screen.getByText(/Вопрос с рисунком из методички/)).toBeTruthy();
    // Поле ввода для такого вопроса не рисуется: отвечать всё равно нечем.
    expect(screen.queryByPlaceholderText("Введите ответ")).toBeNull();
  });

  it("вопрос-картинка не попадает в знаменатель результата", async () => {
    render(<LegacyMCTests subjectIds={["chemistry"]} initialTestId="chem-test-figure" />);
    await waitFor(() => expect(screen.getByText(/Отвечено 0 из/)).toBeTruthy());
    expect(screen.getByText(/Отвечено 0 из 1/)).toBeTruthy();
  });
});
