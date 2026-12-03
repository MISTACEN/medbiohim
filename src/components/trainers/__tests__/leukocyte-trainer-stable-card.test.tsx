import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LeukocyteDifferentialTrainer } from "@/components/lectures/LeukocyteDifferentialTrainer";

/**
 * B-126: «Лейкоцитарная формула».
 *
 * Карточка раунда должна быть стабильным ключом: набор текста и повторный
 * монтаж не могут подменить препарат, иначе ответы проверяются по чужому
 * эталону.
 */

const RAW = JSON.stringify({ mode: "case", sourceMode: "mixed", visualMode: "drawing", rounds: 5 });

function resultCardText(): string {
  return screen.getAllByText("Результат исследования")[0].parentElement?.textContent || "";
}

function currentCaseText(): string {
  const age = screen.getByText(/Возраст пациента:/).textContent || "";
  return age + "|" + resultCardText();
}

describe("Лейкоцитарная формула: карточка не меняется под вводом (B-126)", () => {
  it("набор текста не перерисовывает карточку и не теряет ответ", () => {
    render(<LeukocyteDifferentialTrainer raw={RAW} />);
    const before = currentCaseText();

    const cell = screen.getByPlaceholderText("Какой это лейкоцит?") as HTMLInputElement;
    fireEvent.change(cell, { target: { value: "нейтрофил" } });
    const norm = screen.getByPlaceholderText("Норма, %") as HTMLInputElement;
    fireEvent.change(norm, { target: { value: "48-78" } });

    expect(currentCaseText()).toBe(before);
    expect((screen.getByPlaceholderText("Какой это лейкоцит?") as HTMLInputElement).value).toBe("нейтрофил");
    expect((screen.getByPlaceholderText("Норма, %") as HTMLInputElement).value).toBe("48-78");
  });

  it("повторный монтаж возвращает ту же карточку и набранные ответы", () => {
    const first = render(<LeukocyteDifferentialTrainer raw={RAW} />);
    const before = currentCaseText();
    fireEvent.change(screen.getByPlaceholderText("Какой это лейкоцит?"), {
      target: { value: "лимфоцит" },
    });
    first.unmount();

    render(<LeukocyteDifferentialTrainer raw={RAW} />);
    expect(currentCaseText()).toBe(before);
    expect((screen.getByPlaceholderText("Какой это лейкоцит?") as HTMLInputElement).value).toBe("лимфоцит");
  });

  it("проверка использует карточку, которая показана на экране", () => {
    render(<LeukocyteDifferentialTrainer raw={RAW} />);
    // Заведомо неверные ответы: важен не балл, а то, что эталон разбора
    // совпадает с числом и возрастом на карточке.
    const cardResult = resultCardText();
    const percentIn = (value: string) => (value.match(/(\d+(?:[.,]\d+)?)\s*%/) || [])[1] || "";
    fireEvent.change(screen.getByPlaceholderText("Какой это лейкоцит?"), { target: { value: "базофил" } });
    fireEvent.change(screen.getByPlaceholderText("Норма, %"), { target: { value: "1-2" } });
    fireEvent.change(screen.getByPlaceholderText("Результат, %"), { target: { value: "99" } });
    fireEvent.change(screen.getByPlaceholderText("Норма / нейтрофилия / ..."), { target: { value: "норма" } });
    fireEvent.click(screen.getByRole("button", { name: "Проверить карточку" }));

    expect(screen.getByText("Результат карточки")).toBeInTheDocument();
    const referenceResult = screen.getByText("3. Результат").parentElement?.textContent || "";
    const resultValue = percentIn(cardResult);
    expect(resultValue).not.toBe("");
    expect(referenceResult).toContain(resultValue);
  });
});
