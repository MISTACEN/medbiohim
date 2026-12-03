/**
 * Ожидаемые элементы схемы для вопроса коллоквиума.
 *
 * Источник — `src/data/physiology-colloquium.json` (questions[].keyPoints).
 * В черновых данных keyPoints может быть пустым: тогда подсказка нейтральная,
 * а не выдуманная — ИИ-проверка опирается на тот же список.
 */

import colloquium from "@/data/physiology-colloquium.json";

export const NEUTRAL_HINT =
  "Нарисуйте схему по вопросу: подпишите элементы и покажите связи между ними.";

type QuestionRecord = {
  id?: number;
  title?: string;
  keyPoints?: unknown;
};

const questions = (colloquium as { questions?: QuestionRecord[] }).questions ?? [];

function readKeyPoint(entry: unknown): string {
  if (typeof entry === "string") return entry.trim();
  if (!entry || typeof entry !== "object") return "";
  const record = entry as Record<string, unknown>;
  for (const field of ["text", "label", "title", "point", "name"]) {
    const value = record[field];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export type QuestionContext = {
  title?: string;
  expected: string[];
};

export function getQuestionContext(questionId?: number): QuestionContext {
  const question = questions.find((item) => item.id === questionId);
  const raw = Array.isArray(question?.keyPoints) ? question.keyPoints : [];
  const expected: string[] = [];
  for (const entry of raw) {
    const text = readKeyPoint(entry);
    if (text && !expected.includes(text)) expected.push(text);
  }
  return { title: question?.title, expected };
}

export function getExpectedElements(questionId?: number): string[] {
  return getQuestionContext(questionId).expected;
}
