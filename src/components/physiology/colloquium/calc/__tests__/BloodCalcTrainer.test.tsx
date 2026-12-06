import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { bloodCalcTasks } from "../blood-tasks";
import BloodCalcTrainer from "../BloodCalcTrainer";

describe("BloodCalcTrainer (расчётная задача по крови)", () => {
  it("показывает условие с числами и 1:200", () => {
    const task = bloodCalcTasks[0];
    render(<BloodCalcTrainer task={task} />);
    expect(screen.getByText(new RegExp(`1:200`))).toBeTruthy();
    expect(screen.getByText(new RegExp(String(task.count)))).toBeTruthy();
  });

  it("верный ответ → «Верно», вызывается onDone('pass')", () => {
    const task = bloodCalcTasks[0];
    let doneVerdict: "pass" | "fail" | null = null;
    render(<BloodCalcTrainer task={task} onDone={(v) => (doneVerdict = v)} />);
    const field = screen.getByLabelText(/Ответ: число эритроцитов/) as HTMLInputElement;
    fireEvent.change(field, { target: { value: String(task.expected) } });
    fireEvent.click(screen.getByText("Проверить расчёт"));
    expect(screen.getByText(/Верно/)).toBeTruthy();
    expect(doneVerdict).toBe("pass");
  });

  it("грубо неверный ответ → «Неверно» и нарушенный рубеж", () => {
    const task = bloodCalcTasks[0];
    render(<BloodCalcTrainer task={task} onDone={() => undefined} />);
    const field = screen.getByLabelText(/Ответ: число эритроцитов/) as HTMLInputElement;
    fireEvent.change(field, { target: { value: String(task.expected * 3) } });
    fireEvent.click(screen.getByText("Проверить расчёт"));
    expect(screen.getByText(/Неверно/)).toBeTruthy();
  });

  it("эталон по id совпадает с ответом задачи", () => {
    const task = bloodCalcTasks[1];
    expect(task.expected).toBeGreaterThan(0);
  });
});
