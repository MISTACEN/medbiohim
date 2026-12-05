/** Критериальная шкала 0–3 для открытого ответа в «Режиме экзамена».
 *
 *  После проверки ответа студент видит эталон и сам выставляет балл по
 *  критериям (самопроверка — как в остальных местах проекта). Баллы
 *  суммируются по всем открытым ответам попытки; процент считается от
 *  максимума 3 за каждый оценённый ответ.
 *
 *  Модуль чистый (без React и DOM) — покрыт unit-тестами.
 */

export type ExamCriteriaScore = 0 | 1 | 2 | 3;

export type ExamCriterion = {
  score: ExamCriteriaScore;
  title: string;
  /** Что должно быть в ответе, чтобы получить этот балл. */
  description: string;
};

/** Максимальный балл за один открытый ответ. */
export const EXAM_CRITERIA_MAX = 3;

/** Шкала от «неверно» до «полно». */
export const EXAM_CRITERIA: readonly ExamCriterion[] = [
  { score: 0, title: "Неверно", description: "Ответ не по существу или отсутствует." },
  { score: 1, title: "Частично", description: "Верно меньше половины пунктов эталона." },
  { score: 2, title: "Верно с недочётами", description: "Основное верно, но часть пунктов эталона потеряна." },
  { score: 3, title: "Полно", description: "Все пункты эталона раскрыты." },
];

/** Проверка, что значение — допустимый балл шкалы. */
export function isExamCriteriaScore(value: unknown): value is ExamCriteriaScore {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

export type ExamCriteriaTotal = {
  /** Сумма выставленных баллов. */
  sum: number;
  /** Максимум: 3 за каждый оценённый ответ. */
  max: number;
  /** Процент от максимума (0, если ничего не оценено). */
  percent: number;
  /** Сколько ответов студент уже оценил. */
  graded: number;
  /** Все оценённые ответы получили максимум. */
  complete: boolean;
};

/** Суммирует баллы самопроверки; неоценённые ответы (null/undefined) пропускает. */
export function computeExamCriteriaTotal(scores: Array<number | null | undefined>): ExamCriteriaTotal {
  const gradedScores = (Array.isArray(scores) ? scores : []).filter(isExamCriteriaScore);
  const sum = gradedScores.reduce<number>((acc, score) => acc + score, 0);
  const max = gradedScores.length * EXAM_CRITERIA_MAX;
  return {
    sum,
    max,
    percent: max > 0 ? Math.round((sum / max) * 100) : 0,
    graded: gradedScores.length,
    complete: max > 0 && sum === max,
  };
}
