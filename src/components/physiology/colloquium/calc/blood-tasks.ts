/**
 * Расчётные задачи по крови: связка генератора (blood-count) с данными коллоквиума.
 *
 * Задачи «в данных» — это результат generateTask, выведенный в форму, которую
 * может отрисовать и проверить клиент, не обращаясь к ИИ: проверка детерминирована
 * (формула + допуск), разбор границ тоже детерминирован.
 */
import {
  checkAnswer,
  classifyDeviation,
  erythrocytesIn1e12PerLiter,
  generateTask,
  type Check,
  type Deviation,
  type Sex,
} from "./blood-count";

/** Одна расчётная задача по крови, готовая к показу и проверке. */
export type BloodCalcTask = {
  id: number;
  sex: Sex;
  /** Текст условия с числами (что видит студент). */
  statement: string;
  /** Пошаговое решение (раскрывается после попытки). */
  steps: string[];
  /** Эталонный ответ в ×10¹²/л. */
  expected: number;
  /** Допуск проверки, доля (0.02 = 2 %). */
  tolerance: number;
  /** Разбор нарушения границ нормы для эталона. */
  deviation: Deviation;
  /** Эритроцитов в 80 малых квадратах (для ответа «по формуле»). */
  count: number;
};

/**
 * Зарегистрированные расчётные задачи по крови.
 * Seeds выбраны, чтобы затронуть обе границы нормы для обоих полов.
 */
export const BLOOD_CALC_SEEDS: Array<{ seed: number; sex: Sex }> = [
  { seed: 101, sex: "male" }, // ~4,0 ×10¹²/л — нижняя граница
  { seed: 102, sex: "male" }, // выше нормы — эритроцитоз
  { seed: 103, sex: "female" }, // ниже нормы — эритропения
  { seed: 104, sex: "female" }, // в пределах
];

export const bloodCalcTasks: BloodCalcTask[] = BLOOD_CALC_SEEDS.map((t, i) => {
  const gen = generateTask(t.seed, t.sex, i + 1);
  return {
    id: gen.id,
    sex: gen.sex,
    statement: gen.statement,
    steps: gen.steps,
    expected: gen.expected,
    tolerance: gen.tolerance,
    deviation: gen.deviation,
    count: gen.count,
  };
});

export type BloodCheck = {
  /** Проверка ответа с допуском. */
  check: Check;
  /** Как ответ студента соотносится с границами нормы (для его значения). */
  studentDeviation: Deviation;
  /** Короткий итог: pass/fail + что нарушено. */
  summary: string;
};

/** Проверка ответа студента: допуск + разбор, какие границы нарушены. */
export function checkBloodAnswer(task: BloodCalcTask, submitted: number): BloodCheck {
  const check = checkAnswer(submitted, task.expected, task.tolerance);
  const studentDeviation = classifyDeviation(submitted, task.sex);
  const verdict = check.correct ? "Верно (в пределах допуска)" : "Неверно (вне допуска)";
  const summary = `${verdict}. ${studentDeviation.comment}`;
  return { check, studentDeviation, summary };
}

/** Быстрый доступ: эталон в ×10¹²/л по id задачи. */
export function expectedFor(taskId: number): number | null {
  const task = bloodCalcTasks.find((t) => t.id === taskId);
  return task ? task.expected : null;
}

/** Эталон в ×10¹²/л по числу эритроцитов в 80 квадратах. */
export function expectedForCount(count: number): number {
  return erythrocytesIn1e12PerLiter(count);
}
