import { describe, expect, it } from "vitest";
import {
  checkAnswer,
  classifyDeviation,
  erythrocytesIn1e12PerLiter,
  erythrocytesPerLiter,
  erythrocytesPerMm3,
  generateTask,
  makeRng,
  solveSteps,
} from "../blood-count";

describe("формула подсчёта эритроцитов (1:200, 80 квадратов, 1/4000 мм³)", () => {
  it("1 мм³ = число × 10000 (разведение 200 × 4000 / 80)", () => {
    expect(erythrocytesPerMm3(100)).toBe(1_000_000);
    expect(erythrocytesPerMm3(0)).toBe(0);
    expect(erythrocytesPerMm3(400)).toBe(4_000_000);
  });

  it("на литр умножаем на 10⁶, в 10¹²/л — это Э × 0.01", () => {
    expect(erythrocytesPerLiter(100)).toBe(1e12);
    expect(erythrocytesIn1e12PerLiter(100)).toBeCloseTo(1.0, 6);
    // 400 квадратов → 4,00 ×10¹²/л — нижняя граница нормы мужчины.
    expect(erythrocytesIn1e12PerLiter(400)).toBeCloseTo(4.0, 6);
    // 500 квадратов → 5,00 ×10¹²/л — верхняя граница нормы мужчины.
    expect(erythrocytesIn1e12PerLiter(500)).toBeCloseTo(5.0, 6);
  });

  it("объём малого квадрата 1/4000 мм³ даёт множитель 10000", () => {
    expect((1 / 4000) * 4000).toBe(1);
    expect((200 * 4000) / 80).toBe(10000);
  });
});

describe("проверка ответа с допуском", () => {
  it("верный ответ в пределах 2 % — pass", () => {
    const ok = checkAnswer(4.0, 4.0);
    expect(ok.correct).toBe(true);
    expect(ok.withinTolerance).toBe(true);
    expect(ok.deviation).toBe(0);
    expect(checkAnswer(4.04, 4.0).correct).toBe(true);
  });

  it("неверный ответ вне допуска — fail", () => {
    const wrong = checkAnswer(5.0, 4.0);
    expect(wrong.correct).toBe(false);
    expect(wrong.withinTolerance).toBe(false);
    expect(wrong.deviation).toBeCloseTo(0.25, 5);
    expect(wrong.message).toMatch(/Отклонение/);
  });

  it("не число — fail без падения", () => {
    expect(checkAnswer(NaN, 4.0).correct).toBe(false);
    expect(checkAnswer(NaN, 4.0).message).toMatch(/не число/i);
  });

  it("по умолчанию допуск 2 %", () => {
    // 1 % от 4,0 — внутри; 5 % — вне.
    expect(checkAnswer(4.04, 4.0).correct).toBe(true);
    expect(checkAnswer(4.2, 4.0).correct).toBe(false);
  });
});

describe("разбор: какие границы нормы нарушены", () => {
  it("в пределах — норма", () => {
    const ok = classifyDeviation(4.5, "male");
    expect(ok.inRange).toBe(true);
    expect(ok.state).toBe("normal");
    expect(ok.comment).toMatch(/норма/);
  });

  it("выше верхней — эритроцитоз", () => {
    const high = classifyDeviation(5.5, "female");
    expect(high.inRange).toBe(false);
    expect(high.side).toBe("high");
    expect(high.state).toBe("erythrocytosis");
    expect(high.comment).toMatch(/эритроцитоз/);
  });

  it("ниже нижней — эритропения (анемия)", () => {
    const low = classifyDeviation(3.5, "male");
    expect(low.inRange).toBe(false);
    expect(low.side).toBe("low");
    expect(low.state).toBe("erythrocytopenia");
    expect(low.comment).toMatch(/эритропения|анемия/);
  });

  it("границы по полу: 3,8 — эритропения для мужчины (норма от 4,0), норма для женщины (от 3,7)", () => {
    expect(classifyDeviation(3.8, "male").state).toBe("erythrocytopenia");
    expect(classifyDeviation(3.8, "female").inRange).toBe(true);
  });
});

describe("генератор задачи", () => {
  it("детерминирован: один seed — одна задача", () => {
    const a = generateTask(12345, "male");
    const b = generateTask(12345, "male");
    expect(a.count).toBe(b.count);
    expect(a.expected).toBe(b.expected);
    expect(a.statement).toBe(b.statement);
  });

  it("условие содержит число и 1:200, решение — формулу ×10000", () => {
    const task = generateTask(7, "male");
    expect(task.statement).toMatch(/1:200/);
    expect(task.statement).toContain(String(task.count));
    expect(task.steps.length).toBeGreaterThanOrEqual(4);
    expect(task.steps.join("\n")).toMatch(/× 10000/);
  });

  it("эталон совпадает с расчётом, верный ответ проходит, ×2 — fail", () => {
    const task = generateTask(99, "female");
    expect(task.expected).toBeCloseTo(erythrocytesIn1e12PerLiter(task.count), 6);
    expect(checkAnswer(task.expected, task.expected).correct).toBe(true);
    expect(checkAnswer(task.expected * 2, task.expected).correct).toBe(false);
  });

  it("разбор привязан к эталону и полу", () => {
    const task = generateTask(2024, "male");
    expect(task.deviation).toEqual(classifyDeviation(task.expected, "male"));
  });
});

describe("ГПСЧ", () => {
  it("mulberry32 воспроизводим и в [0,1)", () => {
    const x = makeRng(1)();
    const y = makeRng(1)();
    expect(x).toBe(y);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThan(1);
  });
});
