import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DiagnosticumModeChips } from "@/components/trainers/DiagnosticumModeChips";
import type { DiagnosticumOverview } from "@/lib/diagnosticum-api";

const baseModes = [
  { mode: "complex", title: "Разбор препарата" },
  { mode: "exam", title: "Экзамен" },
  { mode: "electronogram", title: "Электронограмма" },
] as DiagnosticumOverview["modes"];

describe("чип «Подписи (выбор)»", () => {
  it("появляется, когда режим доступен, и выбирает labels", () => {
    const onSelect = vi.fn();
    const modes = [
      ...baseModes,
      { mode: "labels", title: "Подписи (выбор)", available: true },
    ] as unknown as DiagnosticumOverview["modes"];
    render(<DiagnosticumModeChips modes={modes} mode="complex" onSelect={onSelect} />);

    const chip = screen.getByRole("button", { name: "Подписи (выбор)" });
    fireEvent.click(chip);
    expect(onSelect).toHaveBeenCalledWith("labels");
  });

  it("скрыт, если сервер пометил режим недоступным", () => {
    const modes = [
      ...baseModes,
      { mode: "labels", title: "Подписи (выбор)", available: false },
    ] as unknown as DiagnosticumOverview["modes"];
    render(<DiagnosticumModeChips modes={modes} mode="complex" onSelect={vi.fn()} />);

    expect(screen.queryByRole("button", { name: "Подписи (выбор)" })).toBeNull();
  });

  it("скрыт, если обзор вообще не знает про labels", () => {
    render(<DiagnosticumModeChips modes={baseModes} mode="complex" onSelect={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Подписи (выбор)" })).toBeNull();
  });
});
