/**
 * Короткий ответ строкой (Ф9-05).
 *
 * ЕГЭ-механика: ответ — строка цифр («312») или слово, а не выбор варианта.
 * Правила взяты из разбора «Решу ЕГЭ» и записаны как данные, а не как ветвление
 * в маршруте:
 *
 *   {any_order: true}  — «13» и «31» оба верны (множество);
 *   {any_order: false} — «312» верен, «321» — нет (последовательность);
 *   пустой шаблон      — строгое совпадение строки (слово, термин).
 *
 * Нормализация: регистр, пробелы и распространённые разделители не влияют на
 * ответ — «3 1 2», «3,1,2», «312.» и «312» дают одно и то же.
 *
 * Модуль намеренно без сети и без БД: тестируется обычным `node --test`.
 */

export type ShortAnswerPattern = { any_order?: boolean } | null | undefined;

export type ShortAnswerResult = {
  /** null — эталона нет, машина не судит. */
  is_correct: boolean | null;
  normalized_given: string;
  normalized_expected: string;
  feedback: string;
};

const SEPARATORS = /[\s.,;:\-–—/\\|"'`()[\]{}]+/g;

/** Приводит ответ к сравнимому виду: нижний регистр, без пробелов и разделителей. */
export function normalizeShortAnswer(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(SEPARATORS, "")
    .trim();
}

function digitsOf(value: string): string[] {
  return value.match(/\d/g) ?? [];
}

export function gradeShortAnswer(
  given: unknown,
  expected: unknown,
  pattern: ShortAnswerPattern = null,
): ShortAnswerResult {
  const normalizedGiven = normalizeShortAnswer(given);
  const normalizedExpected = normalizeShortAnswer(expected);

  // Эталона нет — вердикт не выносим: такой вопрос уходит на ручную проверку.
  if (!normalizedExpected) {
    return {
      is_correct: null,
      normalized_given: normalizedGiven,
      normalized_expected: normalizedExpected,
      feedback: "Эталона нет — ответ проверит преподаватель.",
    };
  }

  if (!normalizedGiven) {
    return {
      is_correct: false,
      normalized_given: normalizedGiven,
      normalized_expected: normalizedExpected,
      feedback: "Пустой ответ.",
    };
  }

  const expectedDigits = digitsOf(normalizedExpected);
  const givenDigits = digitsOf(normalizedGiven);
  const digitsOnly = expectedDigits.length > 0 && expectedDigits.length === normalizedExpected.length;

  let isCorrect: boolean;
  if (digitsOnly) {
    // Цифры сравниваем как цифры: «2,4,6» = «246»; при any_order — как множество.
    isCorrect = pattern?.any_order
      ? [...givenDigits].sort().join("") === [...expectedDigits].sort().join("")
      : givenDigits.join("") === expectedDigits.join("");
  } else {
    isCorrect = normalizedGiven === normalizedExpected;
  }

  return {
    is_correct: isCorrect,
    normalized_given: normalizedGiven,
    normalized_expected: normalizedExpected,
    feedback: isCorrect
      ? "Верно."
      : `Неверно: ожидалось ${normalizedExpected}.`,
  };
}
