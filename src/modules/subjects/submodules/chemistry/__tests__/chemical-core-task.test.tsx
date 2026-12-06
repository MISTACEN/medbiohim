import { beforeEach, describe, expect, it } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";

import { ChemicalCoreTask } from "../ChemicalCoreTask";
import { draftKey, writeDraft } from "@/lib/chemistry/answer-draft";
import type { PracticeQuestion } from "@/lib/chemistry/practice";

/**
 * Ф4-01: задание химии — один ответ из трёх частей (формула, строение,
 * расчёт) и черновик, который переживает перезагрузку.
 */

function question(overrides: Partial<PracticeQuestion> = {}): PracticeQuestion {
  return {
    id: "practice-q1-molar_mass",
    topic: "molar_mass",
    difficulty: 2,
    prompt: "Вычислите молярную массу C6H12O6 (г/моль).",
    answer: { value: 180.16, unit: "г/моль", tolerance: 0.05 },
    steps: ["Состав: C6H12O6."],
    notes: [],
    parts: {
      formula: { expected: "C6H12O6", hint: "Сначала запишите формулу вещества." },
      structure: { expectedFormula: "C6H12O6", hint: "Соберите строение из атомов." },
    },
    ...overrides,
  };
}

function Harness({ item }: { item: PracticeQuestion }) {
  const [value, setValue] = useState("");
  return <ChemicalCoreTask question={item} value={value} onChange={setValue} />;
}

beforeEach(() => {
  window.localStorage.clear();
});

describe("химическое задание: три части в одном вопросе", () => {
  it("показывает формулу, поле для строения и расчёт у вопроса, где нужны все три", () => {
    render(<Harness item={question()} />);

    expect(screen.getByLabelText("Формула вещества")).toBeTruthy();
    expect(screen.getByLabelText("Числовой ответ")).toBeTruthy();
    expect(screen.getByRole("img", { name: /Поле для рисования структурной формулы/ })).toBeTruthy();
    expect(screen.getByText(/Ответ в г\/моль/)).toBeTruthy();
  });

  it("восстанавливает черновик после перезагрузки: формула, рисунок и расчёт", () => {
    writeDraft(question().id, {
      formula: "C6H12O6",
      structure: { atoms: { "1:1": "C", "1:2": "C" }, bonds: [{ a: "1:1", b: "1:2", order: 1 }] },
      calculation: "180,16",
      savedAt: 1_766_000_000_000,
    });

    render(<Harness item={question()} />);

    expect((screen.getByLabelText("Формула вещества") as HTMLTextAreaElement).value).toBe("C6H12O6");
    expect((screen.getByLabelText("Числовой ответ") as HTMLInputElement).value).toBe("180,16");
    expect(screen.getByText(/Черновик ответа восстановлен/)).toBeTruthy();
    // Рисунок восстановлен: два углерода дают «C2» в составе по связям.
    expect(screen.getByText(/Состав по рисунку/)).toBeTruthy();
  });

  it("не ломается у вопроса без строения: остаются формула и расчёт", () => {
    render(
      <Harness
        item={question({
          parts: { formula: { expected: "H2SO4" } },
        })}
      />,
    );

    expect(screen.getByLabelText("Формула вещества")).toBeTruthy();
    expect(screen.getByLabelText("Числовой ответ")).toBeTruthy();
    expect(screen.queryByRole("img", { name: /Поле для рисования структурной формулы/ })).toBeNull();
    expect(screen.queryByText("Строение")).toBeNull();
  });

  it("проверяет формулу по составу, а не по записи", () => {
    render(<Harness item={question()} />);
    const field = screen.getByLabelText("Формула вещества") as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "C6H12O6" } });
    fireEvent.click(screen.getByRole("button", { name: "Проверить формулу" }));
    expect(screen.getByText("верно")).toBeTruthy();

    fireEvent.change(field, { target: { value: "C6H11O6" } });
    fireEvent.click(screen.getByRole("button", { name: "Проверить формулу" }));
    expect(screen.getByText(/Состав не совпадает/)).toBeTruthy();
  });

  it("черновик пишется по id вопроса и не смешивает ответы", () => {
    render(<Harness item={question()} />);
    fireEvent.change(screen.getByLabelText("Формула вещества"), { target: { value: "C6H12O6" } });

    const stored = JSON.parse(window.localStorage.getItem(draftKey(question().id)) || "{}");
    expect(stored.formula).toBe("C6H12O6");
    expect(window.localStorage.getItem(draftKey("другой-вопрос"))).toBeNull();
  });
});
