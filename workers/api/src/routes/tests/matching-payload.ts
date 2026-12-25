/** Builds a repeatable, question-specific choice list for matching questions. */
import { isMatchQuestionType, splitMatchParts } from "../../lib/match-grading.ts";

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function nextRandom(state: { value: number }): number {
  state.value ^= state.value << 13;
  state.value ^= state.value >>> 17;
  state.value ^= state.value << 5;
  return (state.value >>> 0) / 0x1_0000_0000;
}

/**
 * Right-hand choices are derived from the reference answer, but are safe to
 * expose before grading because they contain only the available match labels.
 * The seeded shuffle prevents the choices from revealing left-to-right pairing.
 *
 * Если у вопроса есть полная правая колонка из книги (`options` с
 * `side:"right"`), список берётся из неё: иначе студент видел только верные
 * значения и «угадать» было нечего.
 */
export function matchRightChoices(
  type: unknown,
  questionId: unknown,
  answer: unknown,
  options?: unknown,
): string[] | undefined {
  if (!isMatchQuestionType(type)) return undefined;
  const fromOptions = Array.isArray(options)
    ? (options as any[])
        .filter((option) => option && typeof option === "object" && String(option.side ?? "") === "right")
        .map((option) => String(option.label ?? "").trim())
        .filter(Boolean)
    : [];
  const source = fromOptions.length > 1 ? fromOptions : splitMatchParts(answer).map((value) => value.trim()).filter(Boolean);
  const values = [...new Set(source)];
  const state = { value: hashSeed(String(questionId ?? "")) || 0x9e3779b9 };
  for (let index = values.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(nextRandom(state) * (index + 1));
    [values[index], values[swapIndex]] = [values[swapIndex], values[index]];
  }
  if (values.length > 1 && values.every((value, index) => value === source[index])) {
    values.push(values.shift()!);
  }
  return values;
}

/**
 * Готовит вопрос-соответствие к показу в попытке: делит `options` на колонки.
 *
 * RPC подготовки отдаёт `options` как в базе — обе колонки вместе, — а клиент
 * не может их разделить: пометку `side` срезает нормализация. Из-за этого в
 * «Оргхимия 3.8» вместо двух левых строк интерфейс рисовал пять (11.12).
 */
export function prepareMatchingQuestion<T extends Record<string, any>>(question: T): T {
  if (!question || !isMatchQuestionType(question.type)) return question;
  const raw = Array.isArray(question.options) ? (question.options as any[]) : [];
  const rights = raw.filter((option) => option && typeof option === "object" && String(option.side ?? "") === "right");
  if (!rights.length) return question;
  const lefts = raw.filter((option) => !(option && typeof option === "object" && String(option.side ?? "") === "right"));
  const matchRight =
    (question as any).match_right ??
    matchRightChoices(question.type, question.id, question.answer, rights);
  return { ...question, options: lefts, ...(matchRight ? { match_right: matchRight } : {}) } as T;
}

/**
 * Достаёт из базы настоящие `options` и делит их на колонки.
 *
 * RPC подготовки собирает вопросы так, что обе колонки соответствий схлопываются
 * в один список, а `match_right` остаётся только с верными значениями. Клиент по
 * таким данным не может понять, где левые строки: в «Оргхимия 3.8» вместо двух
 * проб приходило пять, а выбрать можно было только из двух верных (11.12).
 *
 * Поэтому для вопросов-соответствий опции берём напрямую из `questions` и
 * раскладываем по `side`. Лишний запрос — только по matching-вопросам сессии.
 */
export async function hydrateMatchingColumns(
  supabase: any,
  questions: any[] | undefined | null,
): Promise<void> {
  if (!Array.isArray(questions) || !questions.length) return;
  const matching = questions.filter((q) => q && isMatchQuestionType(q.type) && q.id);
  if (!matching.length) return;
  const ids = matching.map((q) => String(q.id));
  try {
    // Только опубликованная и неархивная строка: черновик мог быть в снимке
    // сессии, если вопрос сняли с публикации позже; тогда строки нет и ниже
    // `continue` — у вопроса останутся колонки из снимка сессии.
    const { data } = await supabase
      .from("questions")
      .select("id, options, answer")
      .in("id", ids)
      .eq("is_published", true)
      .is("archived_at", null);
    const rows = Array.isArray(data) ? data : [];
    const byId = new Map(rows.map((row: any) => [String(row.id), row]));
    for (const question of matching) {
      const row: any = byId.get(String(question.id));
      if (!row) continue;
      const raw = Array.isArray(row?.options) ? (row.options as any[]) : [];
      const rights = raw.filter((option) => option && typeof option === "object" && String(option.side ?? "") === "right");
      if (!rights.length) continue;
      const lefts = raw.filter((option) => !(option && typeof option === "object" && String(option.side ?? "") === "right"));
      question.options = lefts;
      question.match_right = matchRightChoices(question.type, question.id, row?.answer ?? question.answer, rights);
    }
  } catch (error) {
    console.error("[matching:hydrate]", String(error));
  }
}
