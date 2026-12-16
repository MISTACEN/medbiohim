/**
 * Надёжность оценки освоения (У-806).
 *
 * Сервер (/progress/mastery, workers/api/src/lib/mastery.ts) считает освоенность
 * темы по вопросам последнего полного теста, но процент сам по себе не отвечает
 * на вопрос «можно ли ему верить»: 100% на двух вопросах — не доказательство.
 * Здесь чистая функция оценки надёжности: размер выборки (сколько вопросов
 * реально отвечено), свежесть последней попытки и правило, когда процент
 * нельзя показывать как уверенный факт.
 *
 * Правило: меньше 5 ответов или меньше 3 разных вопросов — оценка ненадёжна
 * (reliable: false), уровень «low». Свежесть: старше 30 дней — тоже low.
 */
import { plural } from "@/lib/study/mastery-plan";

/** Минимум ответов, чтобы процент по теме считался надёжным. */
export const MIN_ANSWERS = 5;
/** Минимум разных вопросов темы, затронутых ответами. */
export const MIN_QUESTIONS = 3;
/** Попытка старше этого числа дней считается устаревшей. */
export const STALE_DAYS = 30;

export type MasteryLevel = "low" | "medium" | "high";

export type MasteryAssessment = {
  /** Итоговая шкала уверенности: low/medium/high. */
  level: MasteryLevel;
  /** false — процент показывать как уверенный факт нельзя. */
  reliable: boolean;
  /** Сколько ответов реально учтено (выборка). */
  sample: number;
  /** Сколько разных вопросов темы затронуто. */
  questions: number;
  /** Сколько дней прошло с последней попытки (null — попыток нет). */
  freshDays: number | null;
  /** Одно короткое объяснение по-русски. */
  note: string;
};

export type MasteryInput = {
  /** Сколько ответов по теме учтено (правильных + ошибочных). */
  attempts?: number | null;
  /** Сколько из них верных. */
  correct?: number | null;
  /** Сколько из них верных с первой попытки (вопрос без предыдущих ошибок). */
  firstTryCorrect?: number | null;
  /** ISO-момент последней попытки по теме. */
  lastAt?: string | null;
  /** «Сейчас» — для свежести; ISO-строка. */
  now?: string | null;
  /** Сколько вопросов в теме всего (снимок полного теста). */
  totalQuestions?: number | null;
  /**
   * Сколько РАЗНЫХ вопросов темы реально затронуто ответами. Если задано,
   * порог MIN_QUESTIONS считается по нему, а не по размеру снимка: один
   * вопрос, отвеченный пять раз, — не пять разных вопросов.
   */
  questionsTouched?: number | null;
};

const timeOf = (value: string | null | undefined): number => {
  const at = Date.parse(String(value || ""));
  return Number.isFinite(at) ? at : 0;
};

/**
 * Оценка надёжности освоенности темы. Ничего не тянет из сети и не считает
 * сам процент — только решает, можно ли уже посчитанному проценту верить.
 */
export function assessMastery(input: MasteryInput): MasteryAssessment {
  const attempts = Math.max(0, Math.trunc(Number(input?.attempts) || 0));
  const correct = Math.max(0, Math.trunc(Number(input?.correct) || 0));
  const firstTry = Math.max(0, Math.trunc(Number(input?.firstTryCorrect) || 0));
  const total = Math.max(0, Math.trunc(Number(input?.totalQuestions) || 0));
  const touched = Math.max(0, Math.trunc(Number(input?.questionsTouched) || 0));
  // Разных вопросов: если клиент их знает — по ним, иначе по размеру снимка.
  const questions = touched > 0 ? touched : total;
  const lastTime = timeOf(input?.lastAt);
  const nowTime = timeOf(input?.now) || Date.now();
  const freshDays = lastTime ? Math.max(0, Math.floor((nowTime - lastTime) / 86_400_000)) : null;

  const smallSample = attempts < MIN_ANSWERS;
  const fewQuestions = questions > 0 && questions < MIN_QUESTIONS;
  const stale = freshDays != null && freshDays > STALE_DAYS;

  const level: MasteryLevel =
    smallSample || fewQuestions || stale || freshDays == null
      ? "low"
      : attempts >= 10
        ? "high"
        : "medium";

  let note: string;
  if (attempts === 0) {
    note = "Мало данных: попыток нет";
  } else if (smallSample) {
    note = `Мало данных: ${attempts} ${plural(attempts, "попытка", "попытки", "попыток")}`;
  } else if (fewQuestions) {
    note = `Мало вопросов: ${questions} ${plural(questions, "вопрос", "вопроса", "вопросов")} — выборка не показательная`;
  } else if (stale) {
    note = `Данные устарели: последняя попытка ${freshDays} ${plural(freshDays ?? 0, "день", "дня", "дней")} назад`;
  } else {
    note = `Данных достаточно: ${attempts} ${plural(attempts, "попытка", "попытки", "попыток")}${freshDays != null ? `, последняя ${freshDays} ${plural(freshDays, "день", "дня", "дней")} назад` : ""}`;
  }

  return {
    level,
    reliable: level !== "low",
    sample: attempts,
    questions,
    freshDays,
    note,
  };
}
