/**
 * Открытый ответ: два разных режима проверки, а не один.
 *
 * Проблема, которую решает файл: эталон открытого вопроса бывает и термином
 * («Осмос»), и абзацем на 200–600 знаков. Пока оба сравнивались построчно,
 * верный пересказ абзаца всегда получал «не засчитано» — студент писал своими
 * словами и не мог пройти вопрос.
 *
 * Поэтому эталон классифицируется:
 *   - `short`    — термин/формула (≤ 60 знаков, ≤ 6 слов). Сравнивается
 *                  детерминированно по нормализации: регистр, ё, пробелы,
 *                  пунктуация, скобочные синонимы, одна опечатка в длинном
 *                  слове. Пересказ НЕ засчитывается.
 *   - `extended` — развёрнутый ответ. Автоматического вердикта нет: показываем
 *                  эталон и просим студента сверить смысл (самопроверка).
 *                  Ключевые термины эталона — только подсказка, не оценка.
 *
 * Ни одна функция здесь не выдаёт is_correct для развёрнутого ответа:
 * решение принимает человек, а не сравнение строк.
 */
import { answerVariants, normalizedAnswer } from "./question-format.js";

/** Граница «короткий ответ»: длиннее — уже текст, а не термин. */
export const SHORT_ANSWER_MAX_CHARS = 60;
/** Больше шести слов — это фраза/определение, её пересказывают. */
export const SHORT_ANSWER_MAX_WORDS = 6;
/** Сколько ключевых терминов показывать в самопроверке. */
export const KEY_TERMS_LIMIT = 8;

/** Текст эталона без служебной приставки «Верный ответ:». */
export function openAnswerText(value) {
  return String(value ?? "")
    .replace(/^\s*Верный ответ:\s*/i, "")
    .trim();
}

/** Нормализация для сравнения: регистр, ё, пунктуация, пробелы. */
export function normalizeOpenAnswer(value) {
  return String(openAnswerText(value))
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Короткий ответ или развёрнутый — решает форма эталона, а не тип вопроса:
 * в банке «open» и там, и там.
 *
 * @returns {"none"|"short"|"extended"}
 */
export function classifyOpenAnswer(reference) {
  const text = openAnswerText(reference);
  if (!text) return "none";
  const normalized = normalizeOpenAnswer(text);
  if (!normalized) return "none";
  const words = normalized.split(" ").filter(Boolean).length;
  // Второе предложение — это уже объяснение, а не термин: «Осмос.» остаётся
  // коротким, «Осмос. Диффузия …» — развёрнутым.
  const sentences = (text.match(/[.!?;]\s+[A-ZА-ЯЁ]/g) || []).length;
  if (sentences > 0) return "extended";
  if (normalized.length <= SHORT_ANSWER_MAX_CHARS && words <= SHORT_ANSWER_MAX_WORDS) return "short";
  return "extended";
}

/** Расстояние Левенштейна с ранним выходом — допуск на опечатку. */
function editDistanceWithin(a, b, limit) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      row.push(value);
      if (value < best) best = value;
    }
    if (best > limit) return limit + 1;
    prev = row;
  }
  return prev[b.length];
}

/**
 * Короткий ответ: засчитывается только сам термин (или его скобочный синоним).
 * Точное совпадение после нормализации; свободный пересказ — нет.
 * Опечатка прощается только в слитной записи от 6 знаков: «ацетилхолин» →
 * «ацетилхолинн» да, «осмос» → «осмо» нет.
 */
export function gradeShortOpenAnswer(reference, given) {
  const target = normalizedAnswer(openAnswerText(reference));
  const actual = normalizedAnswer(openAnswerText(given));
  if (!target || !actual) return false;
  if (target === actual) return true;
  const squashedTarget = target.replace(/\s+/g, "");
  const squashedActual = actual.replace(/\s+/g, "");
  if (squashedTarget === squashedActual) return true;
  for (const variant of answerVariants(reference)) {
    const ref = normalizedAnswer(variant);
    if (!ref) continue;
    if (ref === actual) return true;
    const squashedRef = ref.replace(/\s+/g, "");
    if (squashedRef === squashedActual) return true;
    if (squashedRef.length < 6 || squashedActual.length < 6) continue;
    if (editDistanceWithin(squashedActual, squashedRef, 1) <= 1) return true;
  }
  return false;
}

const STOP_WORDS = new Set([
  "это", "этот", "эта", "эти", "как", "так", "там", "тут", "где", "когда", "если", "чтобы",
  "или", "либо", "тоже", "также", "еще", "ещё", "уже", "только", "очень", "более", "менее",
  "между", "через", "после", "перед", "около", "почти", "затем", "потом", "при", "для",
  "без", "над", "под", "про", "чем", "тем", "что", "кто", "весь", "вся", "все", "всё",
  "свой", "своя", "свои", "свое", "своё", "который", "которая", "которые", "которое",
  "быть", "был", "была", "было", "были", "есть", "иметь", "имеет", "имеют", "может",
  "могут", "можно", "должен", "должна", "должны", "является", "являются", "происходит",
  "происходят", "называется", "называют", "например", "однако", "поэтому", "потому",
  "кроме", "среди", "внутри", "снаружи", "него", "нее", "неё", "них", "ним", "ними",
  "себя", "собой", "друг", "друга", "другой", "другая", "другие", "каждый", "любой",
]);

/**
 * Ключевые термины эталона — подсказка для самопроверки, не критерий зачёта.
 * Ранжируем по частоте и длине: повторяющееся в эталоне слово важнее
 * случайного. Словоформы схлопываются по первым пяти буквам.
 */
/** Глаголы и причастия в подсказке бесполезны: «открываются» — не термин. */
const VERB_LIKE = /(тся|ться|ются|ется|ают|яют|уют|ует|ирует|ировал|вший|нный)$/;
/** Существительное — вероятный термин: окончания предметных слов. */
const NOUN_LIKE = /(а|я|ь|ость|ение|ание|ация|ция|изм|ит|ат|оз|ид)$/;

function termWeight(entry) {
  const nounBonus = NOUN_LIKE.test(entry.term) ? 2 : 0;
  const verbPenalty = VERB_LIKE.test(entry.term) ? 3 : 0;
  return entry.count * 3 + Math.min(6, entry.term.length) * 0.5 + nounBonus - verbPenalty;
}

export function keyTerms(reference, limit = KEY_TERMS_LIMIT) {
  const words = String(openAnswerText(reference)).match(/[\p{L}\p{N}][\p{L}\p{N}+-]{2,}/gu) || [];
  const byStem = new Map();
  words.forEach((raw, index) => {
    const term = raw.toLowerCase().replace(/ё/g, "е");
    if (STOP_WORDS.has(term)) return;
    if (/^\d+$/.test(term)) return;
    // Обрывок записи «K+-насос» после «/» — не термин.
    if (/^[а-яa-z][+-]/.test(term)) return;
    const stem = term.slice(0, 5);
    const found = byStem.get(stem);
    if (found) found.count += 1;
    else byStem.set(stem, { term, count: 1, order: index });
  });
  return [...byStem.values()]
    .sort((a, b) => termWeight(b) - termWeight(a) || a.order - b.order)
    .slice(0, Math.max(1, limit))
    .map((item) => item.term);
}

/**
 * Что из ключевых терминов эталона студент упомянул. Это подсказка для
 * самопроверки («вы не назвали: реполяризация»), а не вердикт: покрытие
 * терминов не означает, что ответ верен, и наоборот.
 */
export function assessExtendedAnswer(reference, given) {
  const terms = keyTerms(reference);
  const haystack = ` ${normalizeOpenAnswer(given)} `;
  const matched = [];
  const missing = [];
  for (const term of terms) {
    const stem = term.slice(0, Math.min(6, term.length));
    if (haystack.includes(stem)) matched.push(term);
    else missing.push(term);
  }
  return { key_terms: terms, matched_terms: matched, missing_terms: missing };
}
