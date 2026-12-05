import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LabBench } from "..";
import { StoichiometryTab } from "../lab/StoichiometryTab";

/**
 * Панель «Стехиометрия» в лабораторной скамье: связка UI ↔ расчёт.
 * Числа проверяются по средним атомным массам (H = 1,008, O = 15,999),
 * поэтому 4 г H2 дают 35,744 г воды, а не ровно 36.
 */
describe("StoichiometryTab", () => {
  it("по умолчанию считает воду из 4 г H2 и печатает шаги", () => {
    render(<StoichiometryTab />);

    expect(screen.getByText("35,744 г")).toBeTruthy();
    expect(screen.getByText(/^M\(H2\) = 2·1,008 = 2,016 г\/моль/)).toBeTruthy();
    expect(screen.getByText(/^n\(H2\) = m\/M = 4 \/ 2,016 = 1,984 моль/)).toBeTruthy();
    expect(screen.getByText(/^по коэффициентам: n\(H2O\)/)).toBeTruthy();
    expect(screen.getByText(/^m\(H2O\) = n·M/)).toBeTruthy();
  });

  it("пересчитывает выход на лимитирующий реагент", () => {
    render(<StoichiometryTab />);

    fireEvent.change(screen.getByLabelText(/Масса O2/), { target: { value: "8" } });

    expect(screen.getByText("9,008 г")).toBeTruthy();
    // O2 лимитирует, водород остаётся в избытке — это видно и в предупреждении.
    expect(screen.getByText(/H2 в избытке/)).toBeTruthy();
    expect(screen.getByText(/Лимитирует O2/)).toBeTruthy();
  });

  it("показывает ошибку несбалансированного уравнения вместо расчёта", () => {
    render(<StoichiometryTab />);

    fireEvent.change(screen.getByPlaceholderText("H2 + O2 -> H2O"), {
      target: { value: "2H2 + O2 -> H2O" },
    });

    expect(screen.getByRole("alert").textContent).toContain("не сбалансировано");
    expect(screen.queryByText("35,744 г")).toBeNull();
  });
});

describe("LabBench", () => {
  it("открывает стехиометрию отдельной вкладкой лаборатории", () => {
    render(<LabBench />);

    expect(screen.getByRole("tab", { name: "Стехиометрия" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Стехиометрия" }));

    expect(screen.getByPlaceholderText("H2 + O2 -> H2O")).toBeVisible();
    expect(screen.getByText("35,744 г")).toBeVisible();
  });
});
