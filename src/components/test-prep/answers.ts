/**
 * Вариант ответа: строка или объект с ключом/подписью.
 *
 * `correct` остаётся необязательным: его присылает только разбор (банк, экран
 * результата). В контрольной попытке флага нет — определять мультивыбор по нему
 * нельзя (ANSWER-FLAGS-LEAK-2026-12-05).
 */
import { resolveQuestionType } from "@/lib/question-types";

export type QuestionOption = string | { key?: unknown; label?: unknown; correct?: boolean };

/** Типы вопросов, где ответ — набор вариантов, а не один. */
/**
 * Мультивыбор по метаданным вопроса: явный `multi`, `allow_multiple` или тип.
 * Флаги `correct` не используются — сервер больше не отдаёт их до проверки.
 * Тип сверяется с единым реестром `@/lib/question-types` (У-520), а не с
 * локальной копией списка алиасов.
 */
export function questionAllowsMultiple(q: any): boolean {
  if (q?.multi === true) return true;
  if (q?.allow_multiple === true) return true;
  return resolveQuestionType(String(q?.type ?? "").trim().toLowerCase())?.id === "multiple_choice";
}

/** Мультивыбор с учётом серверного вердикта: несколько верных ключей — тоже он. */
export function isMultiChoiceQuestion(q: any, grading?: any): boolean {
  if (questionAllowsMultiple(q)) return true;
  const keys = grading?.correct_keys;
  return Array.isArray(keys) && keys.length > 1;
}

export const optionLabel = (option: QuestionOption) =>
  typeof option === "string" ? option : String(option?.label ?? "");

export const optionKey = (option: QuestionOption, index: number) => {
  if (typeof option === "string") return String.fromCharCode(65 + index);
  const key = option?.key;
  return key != null && String(key).trim() ? String(key) : String.fromCharCode(65 + index);
};

export const optionCorrect = (option: QuestionOption) =>
  typeof option !== "string" && option?.correct === true;

export function parseSelection(value: string | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map((x) => String(x)).filter(Boolean);
  } catch {}
  return value.trim() ? [value.trim()] : [];
}

/** Переводит и ключи (А/1), и старые текстовые ответы в канонические ключи вариантов. */
export function selectedKeys(q: any, value: string | undefined): string[] {
  const options: QuestionOption[] = Array.isArray(q?.options) ? q.options : [];
  const lookup = new Map<string, string>();
  options.forEach((option, index) => {
    const key = optionKey(option, index);
    lookup.set(key.trim().toLowerCase(), key);
    lookup.set(optionLabel(option).trim().toLowerCase(), key);
  });
  // Индекс варианта — только если такого токена ещё нет: у вопросов методичек
  // ключи и есть цифры «1», «2», «3», и индекс 1 перезаписывал ключ «1» ключом
  // второго варианта. Из-за этого ответ «2;1;3» превращался в «3;2».
  options.forEach((option, index) => {
    const token = String(index);
    if (!lookup.has(token)) lookup.set(token, optionKey(option, index));
  });
  const result: string[] = [];
  for (const token of parseSelection(value)) {
    const key = lookup.get(token.trim().toLowerCase());
    if (key && !result.includes(key)) result.push(key);
  }
  return result;
}

export function correctKeys(q: any, grading?: any): string[] {
  if (Array.isArray(grading?.correct_keys) && grading.correct_keys.length) {
    return grading.correct_keys.map(String);
  }
  const options: QuestionOption[] = Array.isArray(q?.options) ? q.options : [];
  const flagged = options.flatMap((option, index) => (optionCorrect(option) ? [optionKey(option, index)] : []));
  if (flagged.length) return flagged;
  // Задание «расставьте по порядку»: эталон в базе — ряд цифр («213»),
  // по цифре на вариант. Порядок массива здесь и есть верный порядок.
  const answer = String(q?.answer ?? "").trim();
  if (
    q?.requires_order &&
    options.length > 1 &&
    answer.length === options.length &&
    /^[1-9][0-9]*$/.test(answer)
  ) {
    const keys = answer.split("").map((digit) => {
      const index = Number(digit) - 1;
      return index >= 0 && index < options.length ? optionKey(options[index], index) : "";
    });
    if (keys.every(Boolean) && new Set(keys).size === keys.length) return keys;
  }
  return [];
}

export function sameSet(a: string[], b: string[]): boolean {
  const norm = (xs: string[]) => Array.from(new Set(xs.map((x) => x.trim().toLowerCase()).filter(Boolean))).sort();
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

export function answerCorrect(q: any, value: string | undefined, grading?: any): boolean {
  if (grading && grading.is_correct != null) return grading.is_correct === true;
  const expected = correctKeys(q, grading);
  if (!expected.length) return false;
  const given = selectedKeys(q, value);
  if (q?.requires_order) return JSON.stringify(given) === JSON.stringify(expected);
  return sameSet(given, expected);
}

export function answerDisplay(q: any, value: string | undefined): string {
  const selected = parseSelection(value);
  if (!selected.length) return "";
  const options: QuestionOption[] = Array.isArray(q?.options) ? q.options : [];
  const keys = selectedKeys(q, value);
  if (keys.length) {
    return keys
      .map((key) => {
        const index = options.findIndex((option, i) => optionKey(option, i) === key);
        const option = index >= 0 ? options[index] : null;
        return option ? `${key}) ${optionLabel(option)}` : key;
      })
      .join("; ");
  }
  return selected.join("; ");
}

export function etalonDisplay(q: any, grading?: any): string {
  const fromServer = String(q?.answer_display || grading?.answer_display || "").trim();
  if (fromServer) return fromServer;
  const options: QuestionOption[] = Array.isArray(q?.options) ? q.options : [];
  const keys = correctKeys(q, grading);
  if (keys.length) {
    // Порядок показываем стрелкой: «2) фенол → 1) п-аминофенол».
    const separator = q?.requires_order ? " → " : "; ";
    return keys
      .map((key) => {
        const index = options.findIndex((option, i) => optionKey(option, i) === key);
        return index >= 0 ? `${key}) ${optionLabel(options[index])}` : key;
      })
      .join(separator);
  }
  return String(q?.answer || "").trim();
}

/** Переключение выбора: одиночный — замена, множественный — инверсия. */
export function toggleSelection(q: any, raw: string | undefined, key: string, isMulti: boolean): string {
  const current = selectedKeys(q, raw);
  const next = isMulti ? (current.includes(key) ? current.filter((x) => x !== key) : [...current, key]) : [key];
  return JSON.stringify(next);
}
