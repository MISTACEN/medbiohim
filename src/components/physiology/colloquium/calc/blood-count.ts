/**
 * Расчётная задача по крови: подсчёт эритроцитов в камере Горяева.
 *
 * Методика (источник — учебник, § «Практические работы (3)», подсчёт
 * эритроцитов): кровь разводят 1:200 в меланжере, подсчитывают в 80 малых
 * квадратах (5 больших по 16 малых), объём малого квадрата = 1/400 мм² × 1/10 мм
 * = 1/4000 мм³. Формула: X = Э × 10000 (10000 = разведение 200 × 4000 / 80),
 * где Э — сумма эритроцитов в 80 малых квадратах, X — число на 1 мм³.
 *
 * Модуль чистый (без DOM и сети): генератор условия, пошаговое решение,
 * проверка ответа с допуском и разбор, какие границы нормы нарушены.
 */

export type Sex = "male" | "female";

/** Границы нормы эритроцитов, ×10¹²/л (источник — учебник). */
export const ERY_NORMAL: Record<Sex, [number, number]> = {
  male: [4.0, 5.0],
  female: [3.7, 4.7],
};

const DILUTION = 200; // разведение крови 1:200
const SMALL_SQUARES = 80; // 5 больших по 16 малых
const SMALL_VOLUME_MM3 = 1 / 4000; // объём малого квадрата в мм³
/** Перевод малого квадрата в 1 мм³: 4000; разведение × 4000 / 80 = 10000. */
const FACTOR_PER_MM3 = (DILUTION * 1 / SMALL_VOLUME_MM3) / SMALL_SQUARES; // 10000

/** Число эритроцитов на 1 мм³ неразведённой крови. */
export function erythrocytesPerMm3(countInSquares: number): number {
  return Math.max(0, countInSquares) * FACTOR_PER_MM3;
}

/** 1 литр = 10⁶ мм³ — число на 1 литр (абсолютное). */
export function erythrocytesPerLiter(countInSquares: number): number {
  return erythrocytesPerMm3(countInSquares) * 1e6;
}

/** Значение в единицах ×10¹²/л (как в учебнике: 4–5 ×10¹²/л). */
export function erythrocytesIn1e12PerLiter(countInSquares: number): number {
  return erythrocytesPerLiter(countInSquares) / 1e12;
}

/** Пошаговое решение: от счёта в квадратах к числу на литр. */
export function solveSteps(countInSquares: number): string[] {
  const perMm3 = erythrocytesPerMm3(countInSquares);
  const perLiter = erythrocytesPerLiter(countInSquares);
  const in1e12 = erythrocytesIn1e12PerLiter(countInSquares);
  return [
    `Подсчитано эритроцитов в 80 малых квадратах: ${countInSquares}.`,
    `Разведение крови 1:200, объём малого квадрата 1/4000 мм³, считаем в 80 квадратах.`,
    `X (на 1 мм³) = Э × 10000 = ${countInSquares} × 10000 = ${perMm3.toFixed(0)} ×10⁶/мм³.`,
    `На 1 литр (×10⁶ мм³): ${perLiter.toExponential(2)} /л.`,
    `В единицах учебника: ${in1e12.toFixed(2)} ×10¹²/л.`,
  ];
}

export type Check = {
  correct: boolean;
  withinTolerance: boolean;
  /** Отклонение по модулю относительно эталона, доля (0..1). */
  deviation: number;
  message: string;
};

/**
 * Проверка ответа с допуском: относительное отклонение ≤ tolerance (по умолчанию 2 %).
 * Правильный ответ в пределах допуска засчитывается как pass, вне — fail.
 */
export function checkAnswer(
  submitted: number,
  expected: number,
  tolerance = 0.02,
): Check {
  const value = Number(submitted);
  const target = Number(expected);
  if (!Number.isFinite(value) || !Number.isFinite(target)) {
    return {
      correct: false,
      withinTolerance: false,
      deviation: Infinity,
      message: "Ответ не числом — введите результат расчёта в ×10¹²/л.",
    };
  }
  const delta = Math.abs(value - target);
  const rel = target === 0 ? (delta === 0 ? 0 : Infinity) : delta / Math.abs(target);
  const withinTolerance = rel <= tolerance;
  return {
    correct: withinTolerance,
    withinTolerance,
    deviation: rel,
    message: withinTolerance
      ? `В пределах допуска (±${Math.round(tolerance * 100)} %): ${value.toFixed(2)} ×10¹²/л.`
      : `Отклонение ${(rel * 100).toFixed(1)} % больше допуска ±${Math.round(tolerance * 100)} %: ${value.toFixed(2)} ×10¹²/л.`,
  };
}

export type Deviation = {
  inRange: boolean;
  /** "low" | "high" | "ok" — какая граница нормы нарушена. */
  side: "low" | "high" | "ok";
  state: "normal" | "erythrocytosis" | "erythrocytopenia";
  /** Текст разбора: какие границы нарушены и клиническое состояние. */
  comment: string;
};

/**
 * Разбор, какие границы нормы нарушены: выше верхней — эритроцитоз,
 * ниже нижней — эритропения (анемия), в пределах — норма.
 */
export function classifyDeviation(valueIn1e12: number, sex: Sex): Deviation {
  const [low, high] = ERY_NORMAL[sex];
  const v = Number(valueIn1e12);
  if (!Number.isFinite(v)) {
    return { inRange: false, side: "low", state: "erythrocytopenia", comment: "Значение не числом." };
  }
  if (v > high) {
    return {
      inRange: false,
      side: "high",
      state: "erythrocytosis",
      comment: `Выше верхней границы (${high} ×10¹²/л): эритроцитоз — относительный или абсолютный.`,
    };
  }
  if (v < low) {
    return {
      inRange: false,
      side: "low",
      state: "erythrocytopenia",
      comment: `Ниже нижней границы (${low} ×10¹²/л): эритропения — анемия.`,
    };
  }
  return {
    inRange: true,
    side: "ok",
    state: "normal",
    comment: `В пределах нормы (${low}–${high} ×10¹²/л): нормальный уровень эритроцитов.`,
  };
}

/** Детерминированный ГПСЧ (mulberry32) — генератор даёт одни и те же числа на один seed. */
export function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type BloodTask = {
  id: number;
  sex: Sex;
  /** Эритроцитов, подсчитанных в 80 малых квадратах. */
  count: number;
  /** Условие с числами. */
  statement: string;
  /** Пошаговое решение. */
  steps: string[];
  /** Эталонный ответ в ×10¹²/л. */
  expected: number;
  /** Допуск проверки, доля (0.02 = 2 %). */
  tolerance: number;
  /** Разбор нарушения границ нормы. */
  deviation: Deviation;
};

/**
 * Генератор расчётной задачи: на seed задаёт число подсчитанных эритроцитов
 * и строит условие, решение, эталон и разбор отклонения.
 */
export function generateTask(seed: number, sex: Sex = "male", id = 1): BloodTask {
  const rng = makeRng(seed);
  // Диапазон, дающий значения у границ нормы: 360–520 → 3,60–5,20 ×10¹²/л.
  const count = Math.round(360 + rng() * 160);
  const expected = erythrocytesIn1e12PerLiter(count);
  const label = sex === "male" ? "мужчины" : "женщины";
  return {
    id,
    sex,
    count,
    statement:
      `Подсчёт эритроцитов у пациента-${label === "мужчины" ? "мужчины" : "женщины"}: ` +
      `кровь разведена 1:200, в 80 малых квадратах камеры Горяева подсчитано ${count} эритроцитов. ` +
      `Определите количество эритроцитов в 1 мм³ и в 1 литре крови и оцените отклонение от нормы.`,
    steps: solveSteps(count),
    expected: Number(expected.toFixed(2)),
    tolerance: 0.02,
    deviation: classifyDeviation(expected, sex),
  };
}
