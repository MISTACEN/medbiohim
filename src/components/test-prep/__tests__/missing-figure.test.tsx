import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MissingFigureNotice, figurePageOf, needsFigure } from "@/components/test-prep/MissingFigureNotice";

describe("предупреждение о ненайденном рисунке", () => {
  it("показывается, когда рисунок упомянут, а media пуст", () => {
    render(
      <MissingFigureNotice
        text="Все заместители проявляют электроноакцепторные свойства в соединении (см. рисунок в сборнике)"
        hasMedia={false}
      />,
    );
    expect(screen.getByText(/нужен рисунок из сборника/)).toBeTruthy();
  });

  it("не показывается, когда рисунок есть", () => {
    const { container } = render(
      <MissingFigureNotice text="Все заместители ... (см. рисунок в сборнике)" hasMedia />,
    );
    expect(container.textContent).toBe("");
  });

  it("не показывается для обычного текста", () => {
    const { container } = render(
      <MissingFigureNotice text="Название электронного эффекта у CN-группы" hasMedia={false} />,
    );
    expect(container.textContent).toBe("");
  });

  it("находит страницу сборника", () => {
    expect(figurePageOf("([структуры на стр. 11])")).toBe(11);
    expect(figurePageOf("Варианты 1–5 — рисунки [стр. 17]")).toBe(17);
    expect(figurePageOf("без страницы")).toBeNull();
    expect(needsFigure("[структуры на стр. 11]")).toBe(true);
    expect(needsFigure("Обозначение эффекта")).toBe(false);
  });
});
