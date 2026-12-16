import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PracticeFrame } from "../PracticeFrame";

/**
 * У-274 — «Практика» как единый экран: общая рамка (заголовок, режимы,
 * фильтры, старт) одинакова у всех трёх предметов, наполнение приходит данными.
 */
describe("PracticeFrame — общая рамка «Практики» (У-274)", () => {
  it("у физиологии, гистологии и химии одна и та же рамка: заголовок «Практика» и старт", () => {
    for (const slug of ["physiology", "histology", "chemistry_organic_physical"]) {
      const { unmount } = render(<PracticeFrame slug={slug} />);
      expect(screen.getByRole("heading", { level: 2, name: "Практика" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Начать" })).toBeTruthy();
      // Без данных режимов и фильтров рамка не рисует пустых блоков.
      expect(screen.queryByRole("tablist")).toBeNull();
      expect(document.querySelector("[data-practice-filters]")).toBeNull();
      unmount();
    }
  });

  it("тип наполнения приходит из манифеста и не меняет рамку", () => {
    const { container, rerender } = render(<PracticeFrame slug="histology" />);
    expect(container.querySelector("section")?.getAttribute("data-practice-kind")).toBe("trainer");
    rerender(<PracticeFrame slug="physiology" />);
    expect(container.querySelector("section")?.getAttribute("data-practice-kind")).toBe("question_bank");
    rerender(<PracticeFrame slug="chemistry_organic_physical" />);
    expect(container.querySelector("section")?.getAttribute("data-practice-kind")).toBe("chemistry");
  });

  it("режимы — данные: переключатель сообщает выбранный режим, активный помечен", () => {
    const onModeChange = vi.fn();
    render(
      <PracticeFrame
        slug="histology"
        modes={[
          { id: "trainer", label: "Тренажёр" },
          { id: "own", label: "Свои препараты" },
        ]}
        activeMode="trainer"
        onModeChange={onModeChange}
      />,
    );
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Тренажёр", "Свои препараты"]);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    expect(tabs[1].getAttribute("aria-selected")).toBe("false");
    fireEvent.click(tabs[1]);
    expect(onModeChange).toHaveBeenCalledWith("own");
  });

  it("фильтры и старт: слот фильтров рисуется, кнопка старта зовёт обработчик и уважает disabled", () => {
    const onStart = vi.fn();
    const { rerender } = render(
      <PracticeFrame
        slug="physiology"
        description="База вопросов с фильтрами по темам"
        filters={<span>Тема: все</span>}
        startLabel="Начать тренировку"
        onStart={onStart}
      >
        <p>Наполнение экрана</p>
      </PracticeFrame>,
    );
    expect(screen.getByText("Тема: все")).toBeTruthy();
    expect(screen.getByText("Наполнение экрана")).toBeTruthy();
    const start = screen.getByRole("button", { name: "Начать тренировку" });
    fireEvent.click(start);
    expect(onStart).toHaveBeenCalledTimes(1);

    rerender(
      <PracticeFrame slug="physiology" startLabel="Начать тренировку" onStart={onStart} startDisabled />,
    );
    const disabledStart = screen.getByRole("button", { name: "Начать тренировку" }) as HTMLButtonElement;
    expect(disabledStart.disabled).toBe(true);
    fireEvent.click(disabledStart);
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("заголовок можно переопределить данными, не меняя каркас", () => {
    render(<PracticeFrame slug="chemistry_organic_physical" title="Практика по химии" />);
    expect(screen.getByRole("heading", { level: 2, name: "Практика по химии" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Начать" })).toBeTruthy();
  });
});
