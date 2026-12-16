import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { HotspotLayer } from "@/components/trainers/HotspotLayer";
import { toHotspotMarks } from "@/shared/histology/hotspot-marks";

/** П. 31: указатели на снимке стали кнопками — выбор подсвечивает структуру и в легенде. */
const marks = toHotspotMarks([
  { x: 0.2, y: 0.3, label: "Ядро", structure: "nucleus" },
  { x: 0.7, y: 0.6, label: "Цитоплазма", structure: "cytoplasm" },
]);

describe("HotspotLayer", () => {
  it("каждый указатель — кнопка с понятным именем и координатами", () => {
    const { container } = render(<HotspotLayer marks={marks} active={null} onSelect={() => undefined} />);
    const first = screen.getByRole("button", { name: "Указатель 1: Ядро" });
    expect(first.style.left).toBe("20%");
    expect(first.style.top).toBe("30%");
    expect(first).toHaveAttribute("aria-pressed", "false");
    expect(container.querySelectorAll("[data-hotspot]")).toHaveLength(2);
  });

  it("клик выбирает указатель, повторный клик снимает выбор", () => {
    const onSelect = vi.fn();
    render(<HotspotLayer marks={marks} active={null} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: "Указатель 2: Цитоплазма" }));
    expect(onSelect).toHaveBeenLastCalledWith(1);

    onSelect.mockClear();
    render(<HotspotLayer marks={marks} active={1} onSelect={onSelect} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Указатель 2: Цитоплазма" })[1]);
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it("выбранный указатель помечен aria-pressed", () => {
    render(<HotspotLayer marks={marks} active={0} onSelect={() => undefined} />);
    expect(screen.getByRole("button", { name: "Указатель 1: Ядро" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Указатель 2: Цитоплазма" })).toHaveAttribute("aria-pressed", "false");
  });

  it("стрелки ←/→ перебирают указатели по кругу", () => {
    const onSelect = vi.fn();
    render(<HotspotLayer marks={marks} active={0} onSelect={onSelect} />);
    const first = screen.getByRole("button", { name: "Указатель 1: Ядро" });
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(onSelect).toHaveBeenLastCalledWith(1);
    fireEvent.keyDown(first, { key: "ArrowLeft" });
    expect(onSelect).toHaveBeenLastCalledWith(1);
    fireEvent.keyDown(first, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it("без указателей слоя нет", () => {
    const { container } = render(<HotspotLayer marks={[]} active={null} onSelect={() => undefined} />);
    expect(container.querySelector("[data-hotspot-layer]")).toBeNull();
  });
});
