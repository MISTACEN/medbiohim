/**
 * Допустимые синонимы названия препарата для текстового ответа.
 *
 * Эталон поля «Что это за препарат?» — название гида, но у части препаратов это
 * название структуры («Жировые включения»), а студент отвечает уровнем ткани:
 * «Жировая ткань». Такое расхождение — не «другой объект», и раньше оно давало
 * 0 баллов (B-128). Поэтому к эталону добавляется то, что реально написано на
 * карточке банка (`preparation.name`, `captions`) и в структурах гида — но
 * только близкие по корню формулировки, чтобы «Ядро» не зачитывалось вместо
 * любого препарата.
 *
 * Чистые функции без Hono и Supabase: проверяются юнит-тестами.
 */
import { preparationAliasNames } from "../../../../../src/shared/histology/preparation-match.ts";
import { normalizeAnswer } from "./grading-text.ts";
import { text } from "./model-base.ts";
import type { CardRow, GuideRow } from "./types.ts";

/** Служебные строки легенды: «Окраска:», «Дополнительный снимок» — не подписи. */
const SERVICE_LINE = /^(окраск|окрашен|дополнительн|доп\.|примечан|подпис[ьи]\b|источник\b|масштаб\b)/i;
/** «А – альвеола», «1. капилляр»: маркер отделяется от текста подписи. */
const MARKED_LINE = /^(?:[А-ЯЁA-Z0-9]{1,2})\s*[.)–—-]\s*(.+)$/u;

/** Слова короче четырёх букв не доказывают родство названий. */
function significantWords(value: string): string[] {
  return normalizeAnswer(value)
    .split(/[\s-]+/)
    .filter((word) => word.length >= 4);
}

/**
 * Одна ли формулировка о другом? Совпадает целиком, входит одна в другую
 * («жировая ткань» ↔ «жировой ткани») или делит значимый корень («жировая» ↔
 * «жировые»). Смысловая близость дальше — уже задача ИИ, а не правил.
 */
export function sharesStem(left: string, right: string): boolean {
  const a = normalizeAnswer(left);
  const b = normalizeAnswer(right);
  if (!a || !b) return false;
  if (a === b) return true;
  if (Math.min(a.length, b.length) >= 5 && (a.includes(b) || b.includes(a))) return true;
  const leftWords = significantWords(a);
  const rightWords = significantWords(b);
  return leftWords.some((word) =>
    rightWords.some((other) => word.slice(0, 5) === other.slice(0, 5)),
  );
}

/** Подписи из `captions`: только короткие строки-названия, без описаний. */
export function captionAliases(captions: unknown): string[] {
  if (!Array.isArray(captions)) return [];
  const result: string[] = [];
  for (const raw of captions) {
    const line = text(raw).replace(/\s+/g, " ").trim();
    if (!line || SERVICE_LINE.test(line)) continue;
    const marked = MARKED_LINE.exec(line);
    const value = (marked ? marked[1] : line).replace(/[.;:,]+$/u, "").trim();
    // Длинная фраза — описание препарата, а не его название.
    if (!value || value.split(/\s+/).length > 6) continue;
    result.push(value);
  }
  return result;
}

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const key = normalizeAnswer(value);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}

/**
 * Словарь ответов, которые проверка принимает наравне с эталоном.
 *
 * - название карточки банка — то, что действительно на снимке;
 * - алиасы гида — как тот же препарат записан в банке;
 * - структуры и подписи — только если делят корень с эталоном или с названием
 *   карточки: иначе «Ядро» принималось бы вместо любого препарата.
 */
export function acceptedAnswerNames(input: {
  primary: string;
  card?: CardRow | null;
  guide?: GuideRow | null;
  structures?: string[];
}): string[] {
  const primary = text(input.primary);
  if (!primary) return [];
  const cardName = text(input.card?.preparation?.name);
  const aliases = input.guide ? preparationAliasNames(input.guide) : [];
  const captions = captionAliases(input.card?.preparation?.captions);
  const structures = input.structures ?? [];
  // Ткань и орган гида — тот же объект на другом уровне описания. Принимаем их
  // только при общем корне с эталоном: «жировая ткань» для «жировых включений»
  // да, «печень» для «ядра» — нет (B-128).
  const levels = [text(input.guide?.tissue), text(input.guide?.organ)].filter(Boolean);

  const result: string[] = [];
  if (cardName) result.push(cardName);
  result.push(...aliases);
  for (const value of levels) {
    if (sharesStem(value, primary) || (cardName && sharesStem(value, cardName))) {
      result.push(value);
    }
  }
  for (const value of structures) {
    if (sharesStem(value, primary) || (cardName && sharesStem(value, cardName))) {
      result.push(value);
    }
  }
  for (const value of captions) {
    if (sharesStem(value, primary) || (cardName && sharesStem(value, cardName))) {
      result.push(value);
    }
  }

  const normalizedPrimary = normalizeAnswer(primary);
  return unique(result.filter((value) => normalizeAnswer(value) !== normalizedPrimary));
}
