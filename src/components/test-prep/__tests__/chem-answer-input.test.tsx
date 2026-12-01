import { describe, expect, it } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { ChemAnswerInput } from "@/components/test-prep/ChemAnswerInput";

function Harness({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return <ChemAnswerInput value={value} onChange={setValue} />;
}

describe("поле ответа по химии", () => {
  it("показывает формулу так, как её прочитает проверяющий", () => {
    render(<Harness initial="C2H5OH2+" />);
    expect(screen.getByText(/Так это прочитает проверяющий/)).toBeTruthy();
    expect(screen.getAllByText("C₂H₅OH₂⁺").length).toBeGreaterThan(0);
  });

  it("после ухода из поля сворачивает обычную запись в индексы", () => {
    render(<Harness initial="C2H5OH2+" />);
    const field = screen.getByPlaceholderText(/Введите свой ответ/) as HTMLTextAreaElement;
    fireEvent.blur(field);
    expect(field.value).toBe("C₂H₅OH₂⁺");
  });

  it("кнопка вставляет стрелку в конец", () => {
    render(<Harness initial="A + B" />);
    fireEvent.click(screen.getByLabelText("Вставить →"));
    const field = screen.getByPlaceholderText(/Введите свой ответ/) as HTMLTextAreaElement;
    expect(field.value).toBe("A + B→");
  });

  it("подсказка объясняет набор без разметки", () => {
    render(<Harness initial="" />);
    expect(screen.getByText(/Печатайте как удобно/)).toBeTruthy();
  });
});
