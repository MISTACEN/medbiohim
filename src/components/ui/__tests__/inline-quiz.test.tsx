import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { InlineQuiz, type InlineQuizQuestion } from "../InlineQuiz";

/**
 * Контракт мини-теста: выбор проверяется сразу (без отдельной кнопки), после
 * ответа виден разбор, «ещё раз» возвращает вопрос в исходное состояние, а
 * счётчик считает только текущие правильные ответы. Тап-зоны — от 44 px.
 */
const QUESTIONS: InlineQuizQuestion[] = [
  {
    id: "db",
    prompt: "Где хранятся вопросы и прогресс?",
    options: ["В Postgres", "Только в Redis", "В файлах на устройстве"],
    correctIndex: 0,
    explanation: "Postgres — источник истины, Redis только кэш.",
  },
  {
    id: "rights",
    prompt: "Кто проверяет права?",
    options: ["Браузер", "Сервер", "Преподаватель"],
    correctIndex: 1,
    explanation: "Каждый запрос к личным данным проверяется на сервере.",
  },
];

function pick(name: RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
}

describe("InlineQuiz", () => {
  it("верный ответ проверяется сразу и показывает разбор", () => {
    render(<InlineQuiz questions={QUESTIONS} />);

    expect(screen.queryByRole("status")).toBeNull();
    pick(/В Postgres/);

    expect(screen.getByRole("status").textContent).toContain("Верно");
    expect(screen.getByText("Postgres — источник истины, Redis только кэш.")).toBeTruthy();
    expect(screen.getByText(/Правильно: 1 из 2/)).toBeTruthy();
  });

  it("неверный ответ сразу говорит об ошибке и подсвечивает верный вариант", () => {
    render(<InlineQuiz questions={QUESTIONS} />);

    pick(/В файлах на устройстве/);

    expect(screen.getByRole("status").textContent).toContain("Неверно");
    const correct = screen.getByRole("button", { name: /В Postgres/ });
    const wrong = screen.getByRole("button", { name: /В файлах на устройстве/ });
    expect(correct.className).toContain("--status-ok");
    expect(wrong.className).toContain("--status-critical");
    expect(screen.getByText(/Правильно: 0 из 2/)).toBeTruthy();
  });

  it("«ещё раз» снимает ответ, разбор и накрученный счётчик", () => {
    render(<InlineQuiz questions={QUESTIONS} />);

    pick(/В Postgres/);
    expect(screen.getByText(/Правильно: 1 из 2/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Ещё раз/ }));

    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText("Postgres — источник истины, Redis только кэш.")).toBeNull();
    expect(screen.getByText(/Правильно: 0 из 2/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /В Postgres/ }).hasAttribute("disabled")).toBe(false);

    pick(/В Postgres/);
    expect(screen.getByText(/Правильно: 1 из 2/)).toBeTruthy();
  });

  it("счётчик складывает правильные ответы по всем вопросам", () => {
    render(<InlineQuiz questions={QUESTIONS} />);

    pick(/В Postgres/);
    pick(/Сервер/);

    expect(screen.getByText(/Правильно: 2 из 2/)).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(2);
  });

  it("варианты и кнопки дают тап-зону не меньше 44 px", () => {
    render(<InlineQuiz questions={QUESTIONS} />);

    for (const button of screen.getAllByRole("button")) {
      expect(button.className).toContain("min-h-[44px]");
    }

    pick(/В Postgres/);
    for (const button of screen.getAllByRole("button")) {
      expect(button.className).toContain("min-h-[44px]");
    }
  });

  it("пустой список вопросов не рендерит пустую карточку", () => {
    const { container } = render(<InlineQuiz questions={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
