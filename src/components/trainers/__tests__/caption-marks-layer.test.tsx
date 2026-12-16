import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CaptionMarksLayer } from "@/components/trainers/CaptionMarksLayer";
import { toCaptionMarks } from "@/shared/diagnosticum/caption-marks";

/** П. 30: слой подписей рисует номера на местах структур и слушается переключателя. */
const marks = toCaptionMarks([
  { caption_text: "Ядро", x: 0.25, y: 0.5 },
  { caption_text: "Цитоплазма", x: 1, y: 0 },
]);

describe("CaptionMarksLayer", () => {
  it("рисует маркеры с номерами и координатами в процентах", () => {
    const { container } = render(<CaptionMarksLayer marks={marks} visible />);
    const layer = container.querySelector("[data-caption-marks]");
    expect(layer).not.toBeNull();
    // Слой не перехватывает мышь: иначе ломается зум просмотрщика.
    expect(layer?.className).toContain("pointer-events-none");
    const first = container.querySelector('[data-caption-mark="1"]') as HTMLElement;
    expect(first.style.left).toBe("25%");
    expect(first.style.top).toBe("50%");
    expect(first).toHaveAttribute("title", "Ядро");
    expect(first).toHaveTextContent("1");
    expect(container.querySelector('[data-caption-mark="2"]')).toHaveTextContent("2");
  });

  it("скрытый слой ничего не рисует", () => {
    const { container } = render(<CaptionMarksLayer marks={marks} visible={false} />);
    expect(container.querySelector("[data-caption-marks]")).toBeNull();
  });

  it("без подписей слоя нет", () => {
    const { container } = render(<CaptionMarksLayer marks={[]} visible />);
    expect(container.querySelector("[data-caption-marks]")).toBeNull();
  });

  it("подписи — не органы управления: кнопок в слое нет", () => {
    render(<CaptionMarksLayer marks={marks} visible />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByTitle("Ядро")).toHaveTextContent("1");
  });
});
