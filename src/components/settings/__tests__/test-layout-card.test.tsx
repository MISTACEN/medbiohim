import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TestLayoutCard } from "../TestLayoutCard";

/**
 * B-171: настройка «Формат отображения тестов» раньше обещала «общий параметр
 * для всех тестов и тренировок», хотя контрольный тест и «Диагностикум» идут по
 * одному заданию. Подпись должна называть реальную область действия.
 */
describe("TestLayoutCard", () => {
  it("не обещает, что формат действует на всех экранах", () => {
    render(<TestLayoutCard trainerLayout="top" onSelect={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "Формат отображения тестов" })).toBeInTheDocument();
    expect(screen.queryByText(/Общий параметр для всех тестов и тренировок/)).toBeNull();
    expect(screen.getByText(/подготовке к тестам/)).toBeInTheDocument();
    expect(screen.getByText(/Диагностикума/)).toBeInTheDocument();
  });

  it("отмечает выбранный вариант и сообщает о выборе", () => {
    const onSelect = vi.fn();
    render(<TestLayoutCard trainerLayout="sidebar" onSelect={onSelect} />);

    const sidebar = screen.getByRole("button", { name: /Сайдбар/ });
    expect(sidebar).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Списком/ })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByRole("button", { name: /Верхняя пагинация/ }));
    expect(onSelect).toHaveBeenCalledWith("top");
  });
});
