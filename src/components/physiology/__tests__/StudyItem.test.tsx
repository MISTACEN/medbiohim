import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import PracticalCard from "@/components/physiology/PracticalCard";
import StudyItem from "@/components/physiology/StudyItem";

describe("StudyItem", () => {
  it("строку без разбора показывает как обычный текст", () => {
    render(<StudyItem item="Кровь как система, функции крови." />);
    expect(screen.getByText("Кровь как система, функции крови.")).toBeInTheDocument();
    expect(screen.queryByText("Показать разбор")).not.toBeInTheDocument();
  });

  it("разбор спрятан до раскрытия", () => {
    render(
      <StudyItem
        item={{ text: "Что такое гематокрит?", answer: "Доля форменных элементов.", short: "Гематокрит = % клеток." }}
      />
    );
    expect(screen.getByText("Что такое гематокрит?")).toBeInTheDocument();
    expect(screen.queryByText("Доля форменных элементов.")).not.toBeVisible();

    fireEvent.click(screen.getByText("Показать разбор"));
    expect(screen.getByText("Доля форменных элементов.")).toBeVisible();
    expect(screen.getByText("Гематокрит = % клеток.")).toBeVisible();
  });
});

describe("PracticalCard", () => {
  it("показывает протокол и вывод из методички", () => {
    render(
      <PracticalCard
        work={{
          number: 1,
          title: "Определение СОЭ",
          body: ["Оснащение: прибор Панченкова."],
          protocol: "Через час измеряют высоту столба плазмы.",
          short: "Норма 2–10 мм/ч.",
        }}
      />
    );
    expect(screen.getByText("Работа 1. Определение СОЭ")).toBeInTheDocument();
    expect(screen.getByText("Оснащение: прибор Панченкова.")).toBeInTheDocument();
    expect(screen.queryByText("Через час измеряют высоту столба плазмы.")).not.toBeVisible();

    fireEvent.click(screen.getByText("Протокол и вывод"));
    expect(screen.getByText("Через час измеряют высоту столба плазмы.")).toBeVisible();
  });

  it("без протокола не рисует пустой блок", () => {
    render(<PracticalCard work={{ number: 2, title: "Подсчёт лейкоцитов", body: ["Методика."] }} />);
    expect(screen.queryByText("Протокол и вывод")).not.toBeInTheDocument();
  });
});
