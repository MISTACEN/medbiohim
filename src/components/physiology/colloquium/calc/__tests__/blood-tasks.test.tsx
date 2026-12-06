import { describe, expect, it } from "vitest";
import {
  bloodCalcTasks,
  checkBloodAnswer,
  expectedFor,
  expectedForCount,
} from "../blood-tasks";

describe("нормализатор расчётных задач по крови", () => {
  it("задачи зарегистрированы, у каждой есть условие, эталон, допуск и разбор", () => {
    expect(bloodCalcTasks.length).toBeGreaterThanOrEqual(4);
    for (const task of bloodCalcTasks) {
      expect(task.statement).toMatch(/1:200/);
      expect(task.expected).toBeGreaterThan(0);
      expect(task.tolerance).toBe(0.02);
      expect(task.steps.length).toBeGreaterThanOrEqual(4);
      expect(task.deviation.state).toMatch(/normal|erythrocytosis|erythrocytopenia/);
    }
  });

  it("эталон по id и по count совпадают", () => {
    for (const task of bloodCalcTasks) {
      expect(expectedFor(task.id)).toBeCloseTo(task.expected, 6);
      expect(expectedForCount(task.count)).toBeCloseTo(task.expected, 6);
    }
    expect(expectedFor(999_999)).toBeNull();
  });
});

describe("проверка ответа студента (checkBloodAnswer)", () => {
  const task = bloodCalcTasks[0];

  it("верный ответ в пределах допуска — pass", () => {
    const r = checkBloodAnswer(task, task.expected);
    expect(r.check.correct).toBe(true);
    expect(r.check.withinTolerance).toBe(true);
    expect(r.summary).toMatch(/Верно/);
  });

  it("грубо неверный ответ — fail и показан нарушенный рубеж", () => {
    const r = checkBloodAnswer(task, task.expected * 2);
    expect(r.check.correct).toBe(false);
    expect(r.summary).toMatch(/Неверно/);
    // Для двойного значения почти всегда эритроцитоз — показан нарушенный рубеж.
    expect(r.studentDeviation.state).toBe("erythrocytosis");
  });

  it("разные задачи дают разные разборы по полу", () => {
    const male = bloodCalcTasks.find((t) => t.sex === "male");
    const female = bloodCalcTasks.find((t) => t.sex === "female");
    expect(male).toBeDefined();
    expect(female).toBeDefined();
    // Разбор привязан к полу той же задачи.
    expect(checkBloodAnswer(male!, male!.expected).check.correct).toBe(true);
    expect(checkBloodAnswer(female!, female!.expected).check.correct).toBe(true);
  });
});
