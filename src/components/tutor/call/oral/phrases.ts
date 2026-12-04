/**
 * Что и как экзаменатор произносит. Чистые функции: их удобно проверять без
 * браузера, а `useOralExam` только ставит результат в очередь TTS движка.
 */

import type { OralCheckResult, OralVerdict } from "./types";

export const RETRY_PHRASE = "Не расслышал проверку, повторим";
/** Вердикт произносим словами, а не кодом ответа сервера. */
export const VERDICT_LEAD: Record<OralVerdict, string> = {
  correct: "Верно.",
  partial: "Почти верно — не хватает главного.",
  incorrect: "Неверно.",
  unsure: "Не могу оценить.",
};

const VERDICTS: OralVerdict[] = ["correct", "partial", "incorrect", "unsure"];

export function normalizeVerdict(value: unknown): OralVerdict {
  return VERDICTS.includes(value as OralVerdict) ? (value as OralVerdict) : "unsure";
}

/** Первые `max` предложений: длинную обратную связь Android обрывает. */
export function clipSentences(text: string, max = 2): string {
  const normalized = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!normalized) return "";
  const sentences = normalized.match(/[^.!?…]+[.!?…]*/g) ?? [];
  return sentences
    .slice(0, Math.max(1, max))
    .map((sentence) => sentence.trim())
    .filter(Boolean)
    .join(" ");
}

/**
 * Подсказка — первый ключевой термин эталона, а не весь абзац: обрезаем по
 * первому тире/запятой/двоеточию и не больше шести слов.
 */
export function firstKeyTerm(reference: string, maxWords = 6): string {
  const normalized = String(reference ?? "").replace(/\s+/g, " ").trim();
  if (!normalized) return "";
  const sentence = normalized.match(/[^.!?…]+[.!?…]*/)?.[0] ?? normalized;
  const clause = sentence.split(/\s+[—–-]\s+|[,;:]/)[0] ?? sentence;
  const words = clause.trim().split(/\s+/).filter(Boolean).slice(0, Math.max(1, maxWords));
  const term = words.join(" ").replace(/^[«"'(]+|[»"').,;:!?…]+$/g, "").trim();
  if (term) return term;
  return normalized.split(/\s+/).slice(0, 3).join(" ");
}

export function questionSpeech(text: string, index: number): string {
  // Двоеточие, а не точка: TTS режет текст по предложениям, и «Вопрос 1.»
  // стало бы отдельной репликой с лишней паузой.
  return `Вопрос ${index + 1}: ${String(text ?? "").trim()}`;
}

/**
 * Вердикт + короткий разбор и одно предложение эталона. Разбор режем по
 * предложениям (Android обрывает длинную реплику), эталон — не весь абзац.
 */
export function resultSpeech(result: OralCheckResult, reference: string): string {
  const verdict = normalizeVerdict(result.verdict);
  const lead = VERDICT_LEAD[verdict];
  const feedback = clipSentences(String(result.feedback ?? ""), 2);
  if (feedback) {
    const shortReference = clipSentences(reference, 1);
    return shortReference ? `${lead} ${feedback} Коротко: ${shortReference}` : `${lead} ${feedback}`;
  }
  const body = clipSentences(reference, 2);
  return body ? `${lead} ${body}` : lead;
}
