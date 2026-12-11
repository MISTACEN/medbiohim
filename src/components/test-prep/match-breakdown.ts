/**
 * Разбор ошибок в вопросе-соответствии: какая пара верна, какая нет.
 *
 * Сервер считает только «верно N из M пар» (`gradeMatchAnswer`): этого хватает
 * для балла, но студент не видит, ГДЕ ошибся. Здесь мы восстанавливаем пары на
 * клиенте — эталон и его ответ уже пришли в вердикте.
 *
 * Данные:
 * * эталон — строка через «|» (или JSON-массив) в порядке левых вариантов;
 * * ответ — JSON-массив правых частей, выровненный по левым;
 * * слева — подписи вариантов вопроса (`options[].label`).
 */

export type MatchPairState = {
  /** Левая часть — с чем сопоставляют. */
  left: string;
  /** Что выбрал студент (может быть пусто). */
  given: string;
  /** Эталон для этой левой части. */
  expected: string;
  /** Пара верна после нормализации. */
  ok: boolean;
};

/** Нормализация как на сервере: регистр, ё/е, пунктуация, пробелы. */
export function normalizeMatchPart(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[—–−]/g, "-")
    .replace(/[^\p{L}\p{N}\s-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitParts(raw: unknown): string[] {
  const text = String(raw ?? "").trim();
  if (!text) return [];
  if (text.startsWith("[")) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.map((item) => String(item ?? ""));
    } catch {
      // не JSON — режем по «|»
    }
  }
  return text.split(/\s*\|\s*|\r?\n/).map((part) => part.trim());
}

/**
 * Пары для таблицы разбора. `null` — если данных не хватает: без эталона
 * показывать «неверно» было бы неправдой.
 */
export function buildMatchPairs(
  reference: unknown,
  given: unknown,
  leftLabels: string[],
): MatchPairState[] | null {
  const expected = splitParts(reference);
  if (!expected.length) return null;
  const actual = splitParts(given);

  const total = Math.max(expected.length, leftLabels.length);
  const pairs: MatchPairState[] = [];
  for (let index = 0; index < total; index += 1) {
    const want = expected[index] ?? "";
    const got = actual[index] ?? "";
    if (!want && !got) continue;
    pairs.push({
      left: leftLabels[index] ?? `Пара ${index + 1}`,
      given: got,
      expected: want,
      ok: Boolean(want) && normalizeMatchPart(want) === normalizeMatchPart(got),
    });
  }
  return pairs.length ? pairs : null;
}
