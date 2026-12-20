/**
 * Ф4-02: серверная проверка вопросов-соответствий (`match` / `matching`).
 *
 * Клиент присылает JSON-массив правых частей, выровненный по левым вариантам:
 * `["Мотивация","Речь","Память"]`. Эталон вопроса хранится строкой через «|»
 * в том же порядке: `"Мотивация|Речь|Память"`. Старые ответы могли прийти
 * просто строкой с «|» — этот формат тоже принимается.
 *
 * Политика зачёта: частичный ответ считается **неверным**. Доля верных пар
 * пишется в `score` (для разбора и статистики), но `is_correct` = true только
 * когда верны все пары: иначе «угадал одну из пяти» давал бы балл, которого
 * в спецификации теста нет. Это же правило продублировано в SQL-функции
 * `medbiohim_grade_match` (миграция 20261207_question_match_grading.sql) —
 * менять их нужно вместе.
 */

import { MATCH_TYPES } from "../../../../integrations/cloudflare-api/src/question-format.js";

export type MatchGrade = {
  /** Есть ли у вопроса эталон: без него проверять нечего. */
  supported: boolean;
  /** `null` — вердикт не выносится (эталона нет). */
  isCorrect: boolean | null;
  /** Доля верных пар 0..1. */
  score: number;
  correctPairs: number;
  totalPairs: number;
  feedback: string;
};

// У-519b: набор типов-соответствий — из канона (question-format.js), не своя копия.
export function isMatchQuestionType(type: unknown): boolean {
  return MATCH_TYPES.has(String(type ?? "").trim().toLowerCase());
}

/**
 * Нормализация части пары — та же, что у `medbiohim_normalize_answer`:
 * регистр, ё/е, пунктуация и лишние пробелы не должны решать судьбу ответа.
 */
export function normalizeMatchKey(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[ё—–−]/g, (ch) => (ch === "ё" ? "е" : "-"))
    .replace(/[\p{P}«»„“”]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Части через «|» или перевод строки; JSON-массив тоже понимаем. */
export function splitMatchParts(raw: unknown): string[] {
  const text = String(raw ?? "").trim();
  if (!text) return [];
  if (text.startsWith("[")) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.map((item) => String(item ?? ""));
    } catch {
      // Не JSON — разбираем как строку.
    }
  }
  return text.split(/\s*\|\s*|\r?\n/).map((part) => part.trim());
}

export function gradeMatchAnswer(reference: unknown, given: unknown): MatchGrade {
  const expected = splitMatchParts(reference).map(normalizeMatchKey);
  const totalPairs = expected.filter(Boolean).length;
  if (!totalPairs) {
    return {
      supported: false,
      isCorrect: null,
      score: 0,
      correctPairs: 0,
      totalPairs: 0,
      feedback: "Для вопроса не задан эталон соответствий.",
    };
  }

  const actual = splitMatchParts(given).map(normalizeMatchKey);
  const answered = actual.filter(Boolean).length;

  if (!answered) {
    return {
      supported: true,
      isCorrect: false,
      score: 0,
      correctPairs: 0,
      totalPairs,
      feedback: "Ответ не указан.",
    };
  }

  let correctPairs = 0;
  for (let index = 0; index < expected.length; index += 1) {
    if (expected[index] && expected[index] === (actual[index] ?? "")) correctPairs += 1;
  }

  const score = Math.round((correctPairs / totalPairs) * 1000) / 1000;
  const isCorrect = correctPairs === totalPairs;
  const feedback = isCorrect
    ? "Все пары сопоставлены верно."
    : correctPairs === 0
      ? "Ни одна пара не сопоставлена верно."
      : `Верно ${correctPairs} из ${totalPairs} пар; частичный ответ засчитывается как неверный.`;

  return { supported: true, isCorrect, score, correctPairs, totalPairs, feedback };
}
