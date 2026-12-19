/**
 * У-754: Socratic-подсказки — два шага вместо готового ответа.
 *
 * Текст подсказки строится только из условия и типа задания (условие, варианты,
 * пары соответствия). Поле `answer`/ключ сюда не входит и не читается, поэтому
 * подсказка физически не может выдать эталон или номер верного варианта.
 * Шагов ровно два: первый даёт общее направление, второй сужает поиск.
 */

export const MAX_HINT_STEPS = 2;

export type SocraticQuestionInput = {
  /** Условие вопроса. */
  text: string;
  /** Варианты ответа (для определения типа задания). */
  options?: string[];
  /** Пары задания «установите соответствие». */
  match?: { left?: string[]; right?: string[] } | null;
};

export type SocraticQuestionKind = "match" | "ordering" | "multiple" | "single";

/** Можно ли открыть подсказку с таким номером: только шаги 1 и 2. */
export function canShowHint(step: number): boolean {
  return Number.isInteger(step) && step >= 1 && step <= MAX_HINT_STEPS;
}

function normalize(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/\s+/g, " ")
    .trim();
}

/** Тип задания по полям вопроса — без чтения ключа. */
export function detectQuestionKind(question: SocraticQuestionInput): SocraticQuestionKind {
  const options = Array.isArray(question?.options) ? question.options : [];
  const match = question?.match;
  if (match && (match.left?.length ?? 0) >= 2 && (match.right?.length ?? 0) >= 2) return "match";
  const text = normalize(question?.text || "");
  if (/последовательн|располож|в правильном порядке|расставьте/.test(text)) return "ordering";
  if (options.length > 1 && /нескольк|все верн|все правильн|выберите все|отметьте все/.test(text)) {
    return "multiple";
  }
  return "single";
}

/** Тексты шагов: общее направление, затем сужение поиска. Без цифр и эталона. */
const HINTS: Record<SocraticQuestionKind, readonly [string, string]> = {
  single: [
    "Определите, о каком процессе или понятии спрашивает условие, и вспомните его место в теме — это сузит круг вариантов.",
    "Сравните варианты попарно и отбросьте те, что противоречат условию или подменяют понятие; верный отвечает на вопрос целиком, а не частично.",
  ],
  multiple: [
    "В условии несколько верных вариантов: разберите их по одному и отмечайте только те, что прямо отвечают на поставленный вопрос.",
    "Проверьте каждый отмеченный вариант на полноту: утверждение, верное лишь частично или относящееся к другому процессу, — лишнее.",
  ],
  ordering: [
    "Вспомните, с чего начинается процесс и что является следствием предыдущего этапа: восстановите логику по шагам.",
    "Расставьте этапы по причинно-следственной связи: если один невозможен без другого, он идёт позже; проверьте переходы между соседними шагами.",
  ],
  match: [
    "Начните с самого очевидного пункта левого столбца и подберите ему вариант справа — остальные пары после этого сузятся.",
    "Для оставшихся пар сравните формулировки: каждому пункту подходит ровно один вариант, а лишние обычно путают соседние понятия.",
  ],
};

/**
 * Подсказка для шага 1 или 2. Для шага вне диапазона возвращает пустую строку:
 * третьей подсказки не существует, после двух открывается разбор.
 */
export function hintForStep(question: SocraticQuestionInput, step: number): string {
  if (!canShowHint(step)) return "";
  const kind = detectQuestionKind(question || { text: "" });
  return HINTS[kind][step - 1];
}
