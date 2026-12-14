import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const refs = vi.fn();
vi.mock("@/lib/api", () => ({
  api: (...args: unknown[]) => refs(...args),
}));

import { ReferenceSheet } from "@/components/questions/ReferenceSheet";

/**
 * Справочник рядом с заданием (№8): раскрывается в потоке, грузится по нажатию,
 * ищет по уже загруженному списку, честно говорит «пусто».
 */
describe("ReferenceSheet", () => {
  beforeEach(() => refs.mockReset());

  it("грузит термины по нажатию и показывает их", async () => {
    refs.mockResolvedValue({ ok: true, data: { items: [
      { id: "1", term: "Осмос", definition: "Диффузия воды через мембрану.", source_title: "Лекция 2" },
      { id: "2", term: "Тонус клетки", definition: "Устойчивое состояние объёма.", source_title: null },
    ] } });
    render(<ReferenceSheet subjectId="s1" />);
    fireEvent.click(screen.getByTestId("reference-open"));
    await waitFor(() => expect(screen.getByText("Осмос")).not.toBeNull());
    expect(refs).toHaveBeenCalledTimes(1);
    // Раскрытие термина даёт определение и источник.
    fireEvent.click(screen.getByText("Осмос"));
    expect(screen.getByText(/Диффузия воды/)).not.toBeNull();
    expect(screen.getByText(/Источник: Лекция 2/)).not.toBeNull();
  });

  it("фильтрует список по введённому слову", async () => {
    refs.mockResolvedValue({ ok: true, data: { items: [
      { id: "1", term: "Осмос", definition: "Вода." },
      { id: "2", term: "Тонус клетки", definition: "Объём." },
    ] } });
    render(<ReferenceSheet />);
    fireEvent.click(screen.getByTestId("reference-open"));
    await waitFor(() => expect(screen.getByText("Тонус клетки")).not.toBeNull());
    fireEvent.change(screen.getByPlaceholderText(/Найти термин/), { target: { value: "осмо" } });
    expect(screen.queryByText("Тонус клетки")).toBeNull();
    expect(screen.getByText("Осмос")).not.toBeNull();
  });

  it("пустой справочник объясняет причину, а не молчит", async () => {
    refs.mockResolvedValue({ ok: true, data: { items: [] } });
    render(<ReferenceSheet subjectId="s9" />);
    fireEvent.click(screen.getByTestId("reference-open"));
    await waitFor(() => expect(screen.getByText(/справочник пока пуст/)).not.toBeNull());
  });
});
