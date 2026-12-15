/**
 * Проверяющий с цитатой: вердикт ИИ обязан опираться на текст источника.
 *
 * Роль «проверяющий» (Том III) требует не просто «верно/неверно», а **цитаты
 * источника**: студент должен видеть, откуда взялся эталон. Проблема: модель
 * охотно выдумывает красивые цитаты, которых в источнике нет — проверить это
 * глазами нельзя, а верить нельзя тем более.
 *
 * Поэтому цитата не принимается на веру: она обязана найтись в эталонном тексте
 * дословно (с точностью до регистра, ё/е, кавычек и переносов). Не нашлась —
 * цитаты нет совсем (`null`), а вердикт остаётся: лучше без ссылки, чем с
 * выдуманной.
 */

export type Citation = {
  /** Дословный фрагмент источника в исходном написании. */
  quote: string;
  /** Смещение найденного фрагмента в нормализованном источнике. */
  at: number;
};

export type CitedCheck<T> = T & { citation: Citation | null };

/** Короче этого цитата бессмысленна: «клетка» есть в любом тексте. */
const MIN_QUOTE = 24;

/**
 * Приведение к сравнимому виду: регистр, ё, кавычки всех видов, тире, лишние
 * пробелы. Длины строк после нормализации сохраняются посимвольно, кроме
 * схлопнутых пробелов — поэтому смещение считается по нормализованному тексту
 * и не выдаётся наружу как «позиция в оригинале».
 */
export function normalizeForMatch(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»„“”"']/g, "")
    .replace(/[–—−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Ищет цитату в источнике.
 *
 * Модель иногда склеивает два соседних предложения через «…» — тогда проверяем
 * самый длинный кусок между многоточиями: он обязан найтись целиком.
 */
export function findCitation(reference: unknown, quote: unknown): Citation | null {
  const source = normalizeForMatch(reference);
  const raw = String(quote ?? "").trim();
  if (!source || !raw) return null;
  const cleaned = raw.replace(/^[«»„“”"'`]+|[«»„“”"'`]+$/g, "").trim();
  const candidates = [cleaned, ...cleaned.split(/…|\.\.\.|;/)]
    .map((part) => part.trim())
    .filter((part) => normalizeForMatch(part).length >= MIN_QUOTE)
    .sort((a, b) => normalizeForMatch(b).length - normalizeForMatch(a).length);
  for (const candidate of candidates) {
    const needle = normalizeForMatch(candidate);
    const at = source.indexOf(needle);
    if (at >= 0) return { quote: candidate.slice(0, 600), at };
  }
  return null;
}

/**
 * Приклеивает проверенную цитату к вердикту.
 *
 * `reference` — эталонный текст (фрагмент лекции, разбора, условие задачи).
 * Если эталона нет, цитаты тоже нет: ссылаться не на что.
 */
export function attachCitation<T extends { quote?: unknown }>(check: T, reference: unknown): CitedCheck<Omit<T, "quote">> {
  const { quote, ...rest } = check;
  return { ...(rest as Omit<T, "quote">), citation: findCitation(reference, quote) };
}
