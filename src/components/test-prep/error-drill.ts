/**
 * «Отработка ошибок»: очередь слабых вопросов завершённого полного прохода.
 *
 * Правило пользователя: один раз прошёл весь тест → он выявил слабые вопросы →
 * дальше крутишь только их, пока не перестанешь ошибаться. «Перестал» — это
 * N верных подряд (по умолчанию 3); ошибка сбрасывает серию и возвращает вопрос
 * в конец очереди, поэтому забытый вопрос всплывает снова.
 *
 * Логика вынесена из компонента и не зависит от React: серия, очередь и круги
 * считаются чистыми функциями, их проверяют тесты без DOM.
 */
import { answerCorrect, correctKeys } from "@/components/test-prep/answers";

/** Серия верных подряд, после которой вопрос считается закрытым. */
export const ERROR_DRILL_STREAK = 3;

export type ErrorDrillState = {
  /** Сколько слабых вопросов было на старте (знаменатель «закрыто 7 из 12»). */
  total: number;
  requiredStreak: number;
  /** Открытые вопросы в порядке опроса; первый — текущий. */
  queue: string[];
  /** Верных подряд по каждому вопросу; ошибка обнуляет. */
  series: Record<string, number>;
  /** Закрытые вопросы (набрали requiredStreak верных подряд). */
  closed: string[];
  /** Сколько полных проходов по открытым вопросам уже сделано. */
  rounds: number;
  /** Всего ответов в отработке — для ленты и сводки. */
  answers: number;
  /** Ответов в текущем круге. */
  inRound: number;
};

export type ErrorDrillOptions = {
  requiredStreak?: number;
};

const normalStreak = (value: unknown) => {
  const parsed = Math.trunc(Number(value));
  if (!Number.isFinite(parsed)) return ERROR_DRILL_STREAK;
  return Math.min(10, Math.max(1, parsed));
};

const refText = (value: unknown) =>
  String(value ?? "")
    .replace(/^Верный ответ:\s*/i, "")
    .trim();

/** Нормализация открытого ответа: регистр, ё, знаки — одно сравнение по смыслу. */
const normalizeText = (value: unknown) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Можно ли вообще отрабатывать вопрос: закрытый без единого верного варианта и
 * открытый без эталона проверить локально нечем — он не должен попадать ни в
 * очередь, ни в счётчик ошибок.
 */
export function canDrillQuestion(question: any): boolean {
  if (!question || question.id == null) return false;
  const closed = question.is_closed !== false && Array.isArray(question.options) && question.options.length > 0;
  if (closed) return correctKeys(question).length > 0;
  return Boolean(refText(question.answer) || refText(question.answer_display));
}

/**
 * Слабые вопросы завершённой попытки: неверные и частично верные.
 *
 * Без ответа сюда не попадают: пропущенный вопрос — это не ошибка отработки,
 * а незакрытая часть прохождения, её видно в итогах отдельным цветом.
 */
export function weakQuestionIds(
  questions: { id: string }[],
  answers: Record<string, string | undefined>,
  grading: Record<string, any>,
): string[] {
  const ids: string[] = [];
  for (const question of questions) {
    if (!question || !canDrillQuestion(question)) continue;
    const given = answers?.[question.id];
    // Ответа не было — вопрос не отвечен, а не отвечен неверно.
    if (given == null || String(given).trim() === "") continue;
    const verdict = grading?.[question.id];
    if (!verdict) continue;
    if (isPartialVerdict(verdict) || verdict.is_correct === false) ids.push(question.id);
  }
  return ids;
}

function isPartialVerdict(verdict: any): boolean {
  if (!verdict) return false;
  const score = Number(verdict.score);
  return Number.isFinite(score) && score > 0 && score < 1;
}

export function createErrorDrill(ids: string[], options: ErrorDrillOptions = {}): ErrorDrillState {
  const queue = Array.from(new Set((ids || []).map((id) => String(id)).filter(Boolean)));
  return {
    total: queue.length,
    requiredStreak: normalStreak(options.requiredStreak),
    queue,
    series: {},
    closed: [],
    rounds: 0,
    answers: 0,
    inRound: 0,
  };
}

/** Текущий вопрос или null, когда отработка закрыта. */
export function drillCurrentId(state: ErrorDrillState): string | null {
  return state.queue[0] ?? null;
}

export function drillStreak(state: ErrorDrillState, id: string | null | undefined): number {
  if (!id) return 0;
  return state.series[String(id)] ?? 0;
}

export function drillDone(state: ErrorDrillState): boolean {
  return state.queue.length === 0;
}

export type ErrorDrillSummary = {
  total: number;
  closed: number;
  rounds: number;
  answers: number;
  open: number;
};

export function errorDrillSummary(state: ErrorDrillState): ErrorDrillSummary {
  return {
    total: state.total,
    closed: state.closed.length,
    rounds: state.rounds,
    answers: state.answers,
    open: state.queue.length,
  };
}

/**
 * Один ответ в отработке.
 *
 * Верно → серия +1; на requiredStreak вопрос закрывается и уходит из очереди.
 * Неверно → серия 0, вопрос возвращается в конец очереди: он всплывёт снова
 * после остальных, поэтому «выучил и забыл» не проходит.
 */
export function answerErrorDrill(state: ErrorDrillState, correct: boolean): ErrorDrillState {
  const current = drillCurrentId(state);
  if (!current) return state;
  const openBefore = state.queue.length;
  const rest = state.queue.slice(1);
  const series = { ...state.series };
  const closed = [...state.closed];
  const requeue: string[] = [];

  if (correct) {
    const streak = (series[current] ?? 0) + 1;
    series[current] = streak;
    if (streak >= state.requiredStreak) closed.push(current);
    else requeue.push(current);
  } else {
    series[current] = 0;
    requeue.push(current);
  }

  const inRound = state.inRound + 1;
  const roundFinished = inRound >= openBefore;
  return {
    ...state,
    queue: [...rest, ...requeue],
    series,
    closed,
    rounds: state.rounds + (roundFinished ? 1 : 0),
    answers: state.answers + 1,
    inRound: roundFinished ? 0 : inRound,
  };
}

/**
 * Локальная проверка ответа после завершения попытки: эталоны уже раскрыты,
 * поэтому ради отработки не нужен round-trip к серверу.
 */
export function drillAnswerCorrect(question: any, value: string | undefined): boolean {
  if (value == null || String(value).trim() === "") return false;
  const closed = question?.is_closed !== false && Array.isArray(question?.options) && question.options.length > 0;
  if (closed) return answerCorrect(question, value);
  const given = normalizeText(value);
  if (!given) return false;
  return [question?.answer, question?.answer_display]
    .map((reference) => normalizeText(refText(reference)))
    .filter(Boolean)
    .some((reference) => reference === given);
}
