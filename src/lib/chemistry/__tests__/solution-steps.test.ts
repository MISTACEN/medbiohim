import { describe, expect, it } from "vitest";

import { checkSolutionSteps, failedStepIds, type ReferenceStep } from "@/lib/chemistry/solution-steps";

const STEPS: ReferenceStep[] = [
  { id: "formula", title: "Формула продукта", kind: "formula", expected: "H2O" },
  { id: "equation", title: "Уравнение реакции", kind: "equation", expected: "H2 + O2 -> H2O" },
  { id: "mass", title: "Масса воды", kind: "numeric", expected: "36", tolerance: 0.5 },
  {
    id: "conclusion",
    title: "Вывод",
    kind: "text",
    expected: "При сгорании водорода в кислороде образуется вода",
    keywords: ["водород", "кислород"],
  },
];

describe("проверка решения по шагам", () => {
  it("засчитывает верное решение целиком", () => {
    const result = checkSolutionSteps(STEPS, [
      "H₂O",
      "2H2 + O2 -> 2H2O",
      "35,75 г",
      "При сгорании водорода в кислороде образуется вода.",
    ]);
    expect(result.ok).toBe(true);
    expect(result.correctCount).toBe(4);
    expect(result.total).toBe(4);
    expect(result.firstError).toBeNull();
    expect(result.summary).toMatch(/Все шаги верны \(4 из 4\)/);
    expect(failedStepIds(result)).toEqual([]);
  });

  it("объясняет неверный коэффициент в уравнении: какой элемент не сошёлся", () => {
    const result = checkSolutionSteps(STEPS, [
      "H2O",
      "H2 + O2 -> H2O",
      "36",
      "водород и кислород",
    ]);
    const eq = result.steps.find((step) => step.id === "equation");
    expect(eq?.status).toBe("incorrect");
    expect(eq?.message).toMatch(/кислород \(O\): слева 2, справа 1/);
    expect(eq?.message).toMatch(/Расставьте коэффициенты/);
    expect(result.ok).toBe(false);
    expect(result.firstError?.id).toBe("equation");
    expect(result.summary).toMatch(/Верно 3 из 4 шагов. Первая ошибка — шаг 2 «Уравнение реакции»/);
  });

  it("различает неверный состав вещества и неверный набор веществ", () => {
    const wrongProduct = checkSolutionSteps([STEPS[1]], ["H2 + O2 -> H2O2"]);
    expect(wrongProduct.steps[0].status).toBe("incorrect");
    expect(wrongProduct.steps[0].message).toMatch(/Набор веществ не совпадает с эталоном/);

    const wrongFormula = checkSolutionSteps([STEPS[0]], ["H2O2"]);
    expect(wrongFormula.steps[0].status).toBe("incorrect");
    expect(wrongFormula.steps[0].message).toMatch(/Состав не совпадает/);
  });

  it("ловит арифметическую ошибку в численном шаге и показывает допуск", () => {
    const result = checkSolutionSteps([STEPS[2]], ["18"]);
    const step = result.steps[0];
    expect(step.status).toBe("incorrect");
    expect(step.message).toMatch(/получилось 18, ожидалось 36/);
    expect(step.message).toMatch(/допуск ±0,5/);
    expect(step.message).toMatch(/Пересчитайте этот шаг/);
  });

  it("принимает число с единицами и запятой, но не путает порядок величины", () => {
    expect(checkSolutionSteps([STEPS[2]], ["36,0 г/моль"]).steps[0].status).toBe("correct");
    expect(checkSolutionSteps([STEPS[2]], ["360"]).steps[0].status).toBe("incorrect");
  });

  it("требует ключевые слова в текстовом шаге и объясняет, чего не хватает", () => {
    const bad = checkSolutionSteps([STEPS[3]], ["Образуется вода."]);
    expect(bad.steps[0].status).toBe("incorrect");
    expect(bad.steps[0].message).toMatch(/не хватает обязательного: «водород», «кислород»/);

    const good = checkSolutionSteps([STEPS[3]], ["Водород сгорает в кислороде с образованием воды."]);
    expect(good.steps[0].status).toBe("correct");
  });

  it("помечает пропущенные шаги и сопоставляет ответы по id, а не по порядку", () => {
    const result = checkSolutionSteps(STEPS, [
      { id: "mass", value: "36" },
      { id: "formula", value: "H2O" },
    ]);
    expect(result.steps.find((step) => step.id === "formula")?.status).toBe("correct");
    expect(result.steps.find((step) => step.id === "mass")?.status).toBe("correct");
    expect(result.steps.find((step) => step.id === "equation")?.status).toBe("skipped");
    expect(result.steps.find((step) => step.id === "equation")?.message).toMatch(/Шаг не выполнен/);
    expect(result.summary).toMatch(/Верно 2 из 4 шагов/);
    expect(failedStepIds(result)).toEqual(["equation", "conclusion"]);
  });

  it("не считает пустое решение верным", () => {
    const result = checkSolutionSteps(STEPS, []);
    expect(result.ok).toBe(false);
    expect(result.correctCount).toBe(0);
    expect(result.firstError?.status).toBe("skipped");
  });
});
