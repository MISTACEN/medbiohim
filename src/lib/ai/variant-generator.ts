/**
 * Генерация индивидуальных заданий (стр. 112 списка).
 *
 * Правило проекта (как в src/lib/learning/grading.ts): оценка и сборка варианта
 * — детерминированные, кодом, а не моделью. ИИ-репетитор может ВЫБРАТЬ, какие
 * вопросы дать студенту (по слабым темам), но сам вариант собирается чистой
 * функцией: один seed → один и тот же вариант у студента, преподавателя и в
 * истории попыток. Поэтому `generateVariant(seed, questions)` — чистая
 * арифметика без сети, без базы и без ИИ-вызова.
 *
 * Контракт безопасности (проверяется тестом):
 *  - в собранном варианте НЕТ эталона: ни `correct`, ни текста ответа;
 *  - соответствие «вопрос → правильный ключ» возвращается отдельной картой
 *    для серверной проверки (gradeMap) — её отдаёт только сервер;
 *  - та же функция на клиенте не может подглядеть ответ, потому что ключи
 *    вычисляются из входа, который клиенту уже не содержит эталона.
 */

/** Вопрос-источник в нормализованном виде (как отдаёт воркер). */
export type VariantSourceQuestion = {
  id: string;
  text: string;
  options?: Array<{ key: string; label: string; correct?: boolean }>;
  /** Эталон открытого/короткого ответа: в вариант не попадает. */
  answer?: string | null;
  /** Тема вопроса — для выборки «по слабым местам». */
  topic?: string | null;
};

/** Вопрос варианта: без эталона, с перемешанными вариантами. */
export type VariantQuestion = {
  id: string;
  /** Порядковый номер в варианте, с 1. */
  number: number;
  text: string;
  options: Array<{ key: string; label: string }>;
  topic: string | null;
};

/** Карта проверки: id вопроса → правильный ключ(и) или текст эталона. */
export type VariantGradeMap = Record<string, { keys: string[]; answer: string | null }>;

export type GeneratedVariant = {
  /** Нормализованный числовой seed — тот же вход даёт тот же вариант. */
  seed: number;
  items: VariantQuestion[];
  /** Только для сервера: что считать правильным в каждом задании. */
  gradeMap: VariantGradeMap;
  /** Сколько вопросов выбрано из скольких предложено. */
  picked: number;
  offered: number;
};

/** FNV-1a: строковый seed → 32-битное число (как в src/lib/chemistry/practice.ts). */
export function hashVariantSeed(seed: string | number): number {
  const text = String(seed ?? "").trim() || "0";
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function mulberry32(seed: number) {
  let state = seed >>> 0;
  return function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Тасование Фишера—Йетса на детерминированном ГПСЧ (не Math.random). */
function shuffled<T>(items: readonly T[], next: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

export type GenerateVariantOptions = {
  /**
   * Сколько вопросов взять из списка-источника. По умолчанию — все.
   * ИИ-план повторения передаёт сюда объём индивидуального задания.
   */
  limit?: number;
  /**
   * Слабые темы студента: вопросы этих тем идут первыми и имеют приоритет
   * при ограничении limit. Порядок внутри темы — детерминированный.
   */
  weakTopics?: readonly string[];
};

const MAX_LIMIT = 50;

/** Стабильная перестановка вопросов под seed + порядок «слабые темы первыми». */
export function generateVariant(
  seed: string | number,
  questions: readonly VariantSourceQuestion[] | VariantSourceQuestion,
  options: GenerateVariantOptions = {},
): GeneratedVariant {
  const list = (Array.isArray(questions) ? questions : [questions]).filter(
    (item): item is VariantSourceQuestion => Boolean(item && item.id && typeof item.text === "string"),
  );
  const seedNumber = hashVariantSeed(seed);
  const next = mulberry32(seedNumber);

  const weak = new Set((options.weakTopics ?? []).map((topic) => String(topic).trim()).filter(Boolean));
  // Слабые темы — первыми, внутри каждой группы — детерминированное тасование.
  const weakPart = list.filter((item) => item.topic && weak.has(String(item.topic)));
  const restPart = list.filter((item) => !item.topic || !weak.has(String(item.topic)));
  const ordered = [...shuffled(weakPart, next), ...shuffled(restPart, next)];

  const limit = Math.max(1, Math.min(MAX_LIMIT, Math.trunc(Number(options.limit ?? list.length)) || list.length));
  const picked = ordered.slice(0, Math.min(limit, ordered.length));

  const items: VariantQuestion[] = [];
  const gradeMap: VariantGradeMap = {};
  picked.forEach((source, index) => {
    const rawOptions = Array.isArray(source.options) ? source.options.filter((option) => option && option.label) : [];
    const correctKeys = rawOptions.filter((option) => option.correct === true).map((option) => option.key);
    // Перемешиваем варианты и пере даём новые ключи A, B, C…: студент не может
    // выучить «правильную букву» из другой попытки.
    const mixed = shuffled(rawOptions, next);
    const remap = new Map<string, string>();
    const presented = mixed.map((option, optionIndex) => {
      const newKey = String.fromCharCode(65 + optionIndex);
      remap.set(option.key, newKey);
      return { key: newKey, label: option.label };
    });
    items.push({
      id: String(source.id),
      number: index + 1,
      text: String(source.text),
      options: presented,
      topic: source.topic ? String(source.topic) : null,
    });
    gradeMap[String(source.id)] = {
      keys: correctKeys.map((key) => remap.get(key) ?? key),
      // Эталон открытого ответа остаётся только в карте проверки.
      answer: typeof source.answer === "string" && source.answer.trim() ? source.answer : null,
    };
  });

  return {
    seed: seedNumber,
    items,
    gradeMap,
    picked: items.length,
    offered: list.length,
  };
}
