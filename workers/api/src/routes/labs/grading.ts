/** Проверка ответов лабораторных: детерминированно, без ИИ.
 *
 * Схема шага (expected_answer_schema) собирается из сценария шаблона:
 *   quiz:         { correct: "phenol" }                     — совпадение значения
 *   calculation:  { answer: 25.0, tolerance: 0.05 }          — абсолютный допуск
 *                 { answer: 0.1, tolerance_pct: 3 }          — относительный допуск, %
 *   identification: { accept: ["glomerulus", "клубочек"] }   — одно из значений
 * Числовые ответы сравниваются с допуском, строковые — без учёта пробелов и регистра.
 */

export type LabAnswer = { value?: string | number | null; text?: string | null } | string | number;

export type GradeSchema = {
  correct?: string | number;
  answer?: string | number;
  accept?: Array<string | number>;
  tolerance?: number;
  tolerance_pct?: number;
};

export type Grade = {
  score: number;
  max_score: number;
  percent: number;
  is_correct: boolean;
  graded: boolean;
  feedback: string;
};

function norm(v: unknown): string {
  return String(v ?? "").replace(/\s+/g, " ").trim().toLowerCase().replace(",", ".");
}

function numeric(v: unknown): number | null {
  const n = Number(String(v ?? "").replace(",", ".").trim());
  return Number.isFinite(n) ? n : null;
}

function answerValue(answer: LabAnswer): unknown {
  if (answer === null || answer === undefined) return null;
  if (typeof answer === "object" && !Array.isArray(answer)) {
    const a = answer as { value?: unknown; text?: unknown };
    return a.value ?? a.text ?? null;
  }
  return answer;
}

export function gradeAnswer(
  answers: LabAnswer[],
  schema: GradeSchema | null | undefined,
  maxPoints: number,
): Grade {
  const max = Number.isFinite(maxPoints) && maxPoints > 0 ? Number(maxPoints) : 10;
  const given = answerValue(Array.isArray(answers) ? answers[0] : answers);

  if (!schema) {
    return { score: 0, max_score: max, percent: 0, is_correct: false, graded: false, feedback: "Эталон не задан: ответ уйдёт преподавателю." };
  }

  // 1. Список допустимых значений
  if (Array.isArray(schema.accept) && schema.accept.length) {
    const ok = schema.accept.some((a) => norm(a) === norm(given));
    return {
      score: ok ? max : 0, max_score: max, percent: ok ? 100 : 0, is_correct: ok, graded: true,
      feedback: ok ? "Верно." : `Неверно. Ожидалось одно из: ${schema.accept.join(", ")}.`,
    };
  }

  const expected = schema.answer ?? schema.correct;

  // 2. Числовой ответ с допуском
  if (typeof expected === "number" || (typeof expected === "string" && numeric(expected) !== null && schema.tolerance !== undefined) || schema.tolerance_pct !== undefined) {
    const want = numeric(expected);
    const got = numeric(given);
    if (want === null || got === null) {
      return { score: 0, max_score: max, percent: 0, is_correct: false, graded: true, feedback: "Нужен числовой ответ." };
    }
    const tol = schema.tolerance_pct !== undefined
      ? Math.abs(want) * (Number(schema.tolerance_pct) / 100)
      : Number(schema.tolerance ?? 0);
    const diff = Math.abs(got - want);
    const ok = diff <= tol + 1e-9;
    return {
      score: ok ? max : 0, max_score: max, percent: ok ? 100 : 0, is_correct: ok, graded: true,
      feedback: ok ? "Верно." : `Неверно: ожидалось ${want}${tol ? ` ± ${Number(tol.toFixed(4))}` : ""}, получено ${got}.`,
    };
  }

  // 3. Строковое совпадение (без учёта регистра и пробелов)
  const ok = norm(expected) === norm(given) && norm(expected) !== "";
  return {
    score: ok ? max : 0, max_score: max, percent: ok ? 100 : 0, is_correct: ok, graded: true,
    feedback: ok ? "Верно." : `Неверно: ожидалось «${String(expected)}».`,
  };
}
