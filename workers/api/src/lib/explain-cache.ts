/**
 * Кэш объяснений ИИ по вопросу (У-772).
 *
 * Проблема: «Объяснить с ИИ» под каждым вопросом каждый раз уходил в модель —
 * двадцать студентов, разбирающих одну и ту же ошибку, стоили двадцать
 * генераций одного и того же текста. Разбор ошибки детерминирован: вопрос, мой
 * ответ и эталон у всех одни и те же, значит и объяснение должно быть одно.
 *
 * Здесь только чистая часть: ключ, признак устаревания и системная инструкция.
 * Сеть и БД — в маршруте `routes/ai/explain.ts`, поэтому правила проверяются
 * тестом без Hono и без Supabase.
 */

/** Версия схемы: подняли — старые объяснения считаются устаревшими. */
export const EXPLAIN_CACHE_VERSION = 1;

/** Сколько живёт объяснение. Вопросы и эталоны меняются редко, тексты — тем более. */
export const EXPLAIN_TTL_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Ключ кэша: вопрос + отпечаток промпта.
 *
 * Почему отпечаток, а не просто `question_id`: тот же вопрос объясняют в разных
 * режимах («почему неверно», «уточни», «разбор по эталону») — это разные тексты.
 * Хэш промпта разводит их по разным записям, а одинаковый промпт двух студентов
 * попадает в одну — ровно то, что нужно.
 */
export function explainCacheKey(questionId: string, prompt: string): string {
  return `explain:v${EXPLAIN_CACHE_VERSION}:${questionId}:${promptFingerprint(prompt)}`;
}

/** Короткий устойчивый отпечаток текста (8 байт hex — коллизий на нашем объёме нет). */
export function promptFingerprint(prompt: string): string {
  const text = normalizePrompt(prompt);
  // Две независимые 32-битные свёртки — без криптографии: ключ кэша не секрет.
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b + code, 0x85ebca6b) >>> 0;
  }
  return (a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0")).slice(0, 16);
}

/** Промпт сравнивается без хвостовых пробелов и различий в переносах строк. */
export function normalizePrompt(prompt: string): string {
  return String(prompt || "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** Готовому объяснению можно верить: непустое и не старше TTL. */
export function isFreshExplain(record: { text?: string | null; updated_at?: string | null } | null, now = Date.now()): boolean {
  if (!record || !record.text || !String(record.text).trim()) return false;
  const at = Date.parse(String(record.updated_at || ""));
  if (!Number.isFinite(at)) return false;
  return now - at < EXPLAIN_TTL_MS;
}

/**
 * Ключ должен собираться только для вопроса банка и осмысленного промпта:
 * иначе в кэш попадёт что угодно (например, чужой личный вопрос тьютору).
 */
export function isExplainScope(questionId: unknown, prompt: unknown): boolean {
  const id = String(questionId || "");
  const text = String(prompt || "");
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    && text.trim().length >= 40
    && text.length <= 16000;
}

/**
 * Системная инструкция для объяснения вопроса.
 *
 * Формат тот же, что требует владелец: сначала «что требует вопрос», потом
 * «почему не выбранный вариант», а не свободный пересказ темы.
 */
import { SAFETY_PROMPT_RULE } from "./medical-safety";

export function explainSystemPrompt(subjectName: string | null): string {
  const subject = subjectName ? ` Предмет: ${subjectName}.` : "";
  return [
    "Ты — преподаватель медицинского вуза. Объясняешь студенту один конкретный вопрос теста.",
    subject.trim(),
    "Структура ответа строго такая:",
    "1. «Что требует вопрос» — одной фразой, что именно спрашивают и какой тип ответа ждут.",
    "2. «Почему верный вариант верен» — механизм или факт, без воды.",
    "3. «Почему остальные не подходят» — по одному предложению на вариант, который выглядит похоже.",
    "4. «Как запомнить» — одна короткая опора для памяти.",
    "Не пересказывай учебник и не вводи факты, которых нет в вопросе и эталоне.",
    SAFETY_PROMPT_RULE,
    "Пиши по-русски, коротко, без markdown-заголовков с решётками.",
  ].filter(Boolean).join("\n");
}
