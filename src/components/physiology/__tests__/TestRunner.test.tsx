import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import TestRunner from "../TestRunner";

const mixedGroup = {
  title: "Смешанный банк",
  questions: [
    { number: 1, text: "Вопрос с ключом", options: ["Первый", "Второй"], answer: "2" },
    { number: 2, text: "Вопрос без ключа", options: ["Третий", "Четвёртый"], answer: "" },
  ],
};

const orderGroup = {
  title: "Последовательности",
  questions: [
    {
      number: 1,
      text: "Расположите в правильной последовательности фазы потенциала действия:",
      options: ["Фаза деполяризации", "Фаза реполяризации", "Фаза гиперполяризации"],
      answer: "2,1,3",
    },
  ],
};

const matchGroup = {
  title: "Соответствия",
  questions: [
    {
      number: 1,
      text: "Установите соответствие между гормоном и его действием:",
      options: [],
      match: {
        left: ["Инсулин", "Глюкагон"],
        right: ["Снижает глюкозу крови", "Повышает глюкозу крови"],
      },
      answer: "А-1; Б-2",
    },
  ],
};

describe("TestRunner: последовательность", () => {
  it("засчитывает точный порядок и показывает счётчик позиций", () => {
    render(<TestRunner group={orderGroup} onExit={() => {}} />);

    fireEvent.click(screen.getByText("Фаза реполяризации"));
    fireEvent.click(screen.getByText("Фаза деполяризации"));
    fireEvent.click(screen.getByText("Фаза гиперполяризации"));
    expect(screen.getByText(/выбран порядок: 3 из 3/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Проверить/ }));
    expect(screen.getByText("Верно.")).toBeTruthy();
  });

  it("не засчитывает те же варианты в другом порядке", () => {
    render(<TestRunner group={orderGroup} onExit={() => {}} />);

    fireEvent.click(screen.getByText("Фаза деполяризации"));
    fireEvent.click(screen.getByText("Фаза реполяризации"));
    fireEvent.click(screen.getByText("Фаза гиперполяризации"));
    fireEvent.click(screen.getByRole("button", { name: /Проверить/ }));

    expect(screen.getByText(/Неверно\./)).toBeTruthy();
  });
});

describe("TestRunner: соответствие", () => {
  it("принимает правильные пары", () => {
    render(<TestRunner group={matchGroup} onExit={() => {}} />);

    fireEvent.click(screen.getAllByTitle("Снижает глюкозу крови")[0]);
    fireEvent.click(screen.getAllByTitle("Повышает глюкозу крови")[1]);
    fireEvent.click(screen.getByRole("button", { name: /Проверить/ }));

    expect(screen.getByText("Верно.")).toBeTruthy();
  });

  it("показывает правильное соответствие при ошибке", () => {
    render(<TestRunner group={matchGroup} onExit={() => {}} />);

    fireEvent.click(screen.getAllByTitle("Повышает глюкозу крови")[0]);
    fireEvent.click(screen.getAllByTitle("Снижает глюкозу крови")[1]);
    fireEvent.click(screen.getByRole("button", { name: /Проверить/ }));

    expect(screen.getByText(/Неверно\. Правильное соответствие:/)).toBeTruthy();
  });
});

describe("TestRunner: банк с частичным ключом", () => {
  it("не оценивает вопрос без ключа как неверный", () => {
    render(<TestRunner group={mixedGroup} onExit={() => {}} />);

    fireEvent.click(screen.getByText("Первый"));
    fireEvent.click(screen.getByRole("button", { name: /Проверить/ }));
    expect(screen.getByText(/Неверно\. Правильный ответ: 2\./)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Далее/ }));
    expect(screen.getByText("Вопрос без ключа")).toBeTruthy();
    fireEvent.click(screen.getByText("Третий"));

    expect(screen.queryByText(/Неверно\./)).toBeNull();
    expect(screen.getByText(/режим разбора без оценки/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Завершить/ })).toBeTruthy();
  });

  it("на финише считает процент только по вопросам с ключом", () => {
    render(<TestRunner group={mixedGroup} onExit={() => {}} />);

    fireEvent.click(screen.getByText("Второй"));
    fireEvent.click(screen.getByRole("button", { name: /Проверить/ }));
    expect(screen.getByText("Верно.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Далее/ }));
    fireEvent.click(screen.getByRole("button", { name: /Завершить/ }));

    expect(screen.getByText("1 / 1")).toBeTruthy();
    expect(screen.getByText(/Без оценки: 1 вопросов без ключа/)).toBeTruthy();
  });
});