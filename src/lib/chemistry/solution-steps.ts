/**
 * Проверка решения по шагам с объяснением ошибок (пак 7, стр. 47).
 *
 * Решение разбивается на шаги одного из четырёх видов:
 *  - `formula`   — формула вещества (сравнение по составу, H₂O = H2O);
 *  - `equation`  — уравнение реакции с коэффициентами (баланс по атомам и заряду
 *                  + тот же набор веществ, что в эталоне);
 *  - `numeric`   — число с допуском (единицы измерения отбрасываются);
 *  - `text`      — вывод/обоснование по ключевым словам.
 *
 * На каждый шаг студент получает сообщение: что зачтено, а что нет. Общий итог
 * указывает первую ошибку и подсказывает, что именно перепроверить — а не
 * просто «неверно».
 */

import { checkFormulaPart } from "@/lib/chemistry/task-parts";
import { checkEquation, parseEquation, sideSubstanceKeys, substanceKey } from "./reaction-parse";

export type SolutionStepKind = "formula" | "equation" | "numeric" | "text";

export type ReferenceStep = {
  id: string;
  /** Короткое имя шага для разбора: «Уравнение реакции». */
  title: string;
  kind: SolutionStepKind;
  /**
   * Эталон:
   *  - formula  — формула (напр. «H2SO4»);
   *  - equation — скелет уравнения (коэффициенты можно не расставлять);
   *  - numeric  — число (напр. «35,75»);
   *  - text     — обязательная фраза или список ключевых слов через «;».
   */
  expected: string;
  /** Абсолютный допуск для numeric; по умолчанию 1 % от эталона, но не меньше 0,01. */
  tolerance?: number;
  /** Для text: обязательные ключевые слова (если заданы — проверяются они). */
  keywords?: string[];
};

export type GivenStep = string | { id?: string; value?: string | number | null };

export type StepStatus = "correct" | "incorrect" | "skipped";

export type StepVerdict = {
  id: string;
  title: string;
  kind: SolutionStepKind;
  status: StepStatus;
  given: string;
  expected: string;
  /** Объяснение по шагу: зачтено или что именно не так. */
  message: string;
};

export type SolutionCheck = {
  ok: boolean;
  correctCount: number;
  total: number;
  firstError: StepVerdict | null;
  steps: StepVerdict[];
  summary: string;
};

function parseNumeric(raw: string): number | null {
  const cleaned = String(raw ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s*г\/моль|\s*моль\/л|\s*мл|\s*л|\s*г|\s*моль|\s*кг|\s*%|\s*СМ|\s*мПа|\s*Па/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  // «1 000,5» — пробел как разделитель тысяч убираем только между цифрами.
  const merged = cleaned.replace(/(\d)\s+(\d)/g, "$1$2");
  const match = merged.match(/-?\d+(?:[.,]\d+)?(?:[eE][+-]?\d+)?/);
  if (!match) return null;
  const value = Number(match[0].replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

function normalizeText(value: string): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function checkFormulaStep(expected: string, given: string): { status: StepStatus; message: string } {
  const part = checkFormulaPart(expected, given);
  if (part.status === "correct") {
    return { status: "correct", message: "Формула верна." };
  }
  if (part.status === "incorrect") {
    return {
      status: "incorrect",
      message: `${part.message ?? "Формула не совпадает с эталоном."} Проверьте состав вещества по условию.`,
    };
  }
  return {
    status: "incorrect",
    message: part.message ?? "Не удалось разобрать формулу — проверьте индексы и скобки.",
  };
}

function checkEquationStep(expected: string, given: string): { status: StepStatus; message: string } {
  const check = checkEquation(given);
  if (!check.ok) {
    if (!check.parsed) {
      return {
        status: "incorrect",
        message: `Уравнение не разобрать: ${check.problems.join("; ")}. Пример записи: «2H2 + O2 -> 2H2O».`,
      };
    }
    return {
      status: "incorrect",
      message: `${check.message}. Расставьте коэффициенты заново.`,
    };
  }
  const expectedParsed = parseEquation(expected).parsed;
  if (expectedParsed && check.parsed) {
    const expectedLeft = sideSubstanceKeys(expectedParsed.reactants);
    const expectedRight = sideSubstanceKeys(expectedParsed.products);
    const givenLeft = sideSubstanceKeys(check.parsed.reactants);
    const givenRight = sideSubstanceKeys(check.parsed.products);
    const same =
      expectedLeft.length === givenLeft.length &&
      expectedLeft.every((key, index) => key === givenLeft[index]) &&
      expectedRight.length === givenRight.length &&
      expectedRight.every((key, index) => key === givenRight[index]);
    if (!same) {
      const describe = (keys: string[]) => keys.join(" + ") || "—";
      return {
        status: "incorrect",
        message:
          `Набор веществ не совпадает с эталоном: слева должно быть ${describe(expectedLeft)}, ` +
          `а у вас ${describe(givenLeft)}; справа должно быть ${describe(expectedRight)}, а у вас ${describe(givenRight)}. ` +
          "Проверьте формулы продуктов и направление реакции.",
      };
    }
  }
  return { status: "correct", message: "Уравнение уравнено и соответствует реакции." };
}

function toleranceFor(step: ReferenceStep, expected: number): number {
  if (typeof step.tolerance === "number" && Number.isFinite(step.tolerance) && step.tolerance >= 0) {
    return step.tolerance;
  }
  return Math.max(0.01, Math.abs(expected) * 0.005);
}

function formatNumberRu(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3))).replace(".", ",");
}

function checkNumericStep(step: ReferenceStep, given: string): { status: StepStatus; message: string } {
  const expected = parseNumeric(step.expected);
  if (expected === null) {
    return { status: "incorrect", message: "В эталоне шага не задано число — обратитесь к преподавателю." };
  }
  const actual = parseNumeric(given);
  if (actual === null) {
    return {
      status: "incorrect",
      message: `Не удалось прочитать число из «${given.trim()}». Запишите результат числом (например, 36 или 35,75).`,
    };
  }
  const tolerance = toleranceFor(step, expected);
  const delta = Math.abs(actual - expected);
  if (delta <= tolerance + 1e-12) {
    return { status: "correct", message: "Численный ответ верен." };
  }
  return {
    status: "incorrect",
    message:
      `Число не совпадает: получилось ${formatNumberRu(actual)}, ожидалось ${formatNumberRu(expected)} ` +
      `(допуск ±${formatNumberRu(tolerance)}). Пересчитайте этот шаг — проверьте арифметику, единицы и коэффициенты.`,
  };
}

function checkTextStep(step: ReferenceStep, given: string): { status: StepStatus; message: string } {
  const hay = normalizeText(given);
  const keywords = (step.keywords?.length ? step.keywords : step.expected.split(/[;|]+/))
    .map((item) => normalizeText(item))
    .filter(Boolean);
  if (!keywords.length) {
    return { status: "incorrect", message: "В эталоне шага не заданы ключевые слова." };
  }
  const missing = keywords.filter((keyword) => !hay.includes(keyword));
  if (!missing.length) {
    return { status: "correct", message: "Вывод содержит обязательные элементы." };
  }
  return {
    status: "incorrect",
    message: `В ответе не хватает обязательного: ${missing.map((item) => `«${item}»`).join(", ")}. Допишите обоснование.`,
  };
}

function normalizeGiven(given: GivenStep[]): Map<string, string> | string[] {
  const byId = new Map<string, string>();
  const list: string[] = [];
  for (const item of given) {
    if (item && typeof item === "object" && item.id) {
      byId.set(String(item.id), item.value == null ? "" : String(item.value).trim());
    } else {
      const value = typeof item === "string" ? item : item?.value == null ? "" : String(item.value);
      list.push(value.trim());
    }
  }
  return byId.size ? byId : list;
}

function valueAt(reference: ReferenceStep, index: number, container: Map<string, string> | string[]): string {
  if (Array.isArray(container)) return container[index] ?? "";
  return container.get(reference.id) ?? "";
}

/** Проверяет решение по шагам и возвращает разбор каждого шага. */
export function checkSolutionSteps(reference: ReferenceStep[], given: GivenStep[]): SolutionCheck {
  const container = normalizeGiven(given);
  const steps: StepVerdict[] = reference.map((step, index) => {
    const value = valueAt(step, index, container);
    const base = {
      id: step.id,
      title: step.title,
      kind: step.kind,
      given: value,
      expected: step.expected,
    };
    if (!value) {
      return {
        ...base,
        status: "skipped" as StepStatus,
        message: `Шаг не выполнен: ${step.title.toLowerCase()} — пусто.`,
      };
    }
    let result: { status: StepStatus; message: string };
    switch (step.kind) {
      case "formula":
        result = checkFormulaStep(step.expected, value);
        break;
      case "equation":
        result = checkEquationStep(step.expected, value);
        break;
      case "numeric":
        result = checkNumericStep(step, value);
        break;
      case "text":
        result = checkTextStep(step, value);
        break;
      default:
        result = { status: "incorrect", message: "Неизвестный вид шага." };
    }
    return { ...base, ...result };
  });

  const total = steps.length;
  const correctCount = steps.filter((step) => step.status === "correct").length;
  const firstError = steps.find((step) => step.status !== "correct") ?? null;
  const ok = total > 0 && correctCount === total;
  let summary: string;
  if (!total) {
    summary = "В эталоне нет шагов для проверки.";
  } else if (ok) {
    summary = `Все шаги верны (${correctCount} из ${total}).`;
  } else {
    const firstIndex = firstError ? steps.indexOf(firstError) + 1 : 1;
    summary =
      `Верно ${correctCount} из ${total} шагов. Первая ошибка — ` +
      `шаг ${firstIndex} «${firstError?.title ?? ""}»: ${firstError?.message ?? ""}`;
  }
  return { ok, correctCount, total, firstError, steps, summary };
}

/** Быстрая проверка «какие шаги провалены» для подсветки в интерфейсе. */
export function failedStepIds(check: SolutionCheck): string[] {
  return check.steps.filter((step) => step.status !== "correct").map((step) => step.id);
}

/** Совпадает ли запись вещества с эталоном (реэкспорт для UI). */
export function sameFormula(a: string, b: string): boolean {
  return substanceKey(a) === substanceKey(b);
}
