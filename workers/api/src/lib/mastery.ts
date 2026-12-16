/**
 * Мастерство по вопросам после последнего полного теста.
 *
 * Модель владельца: студент проходит полный тест один раз → тест показывает
 * слабые вопросы → отработка идёт только по ним → проверочный прогон по тем же
 * местам. Поэтому «мастерство» и очередь отработки считаются от последнего
 * ЗАВЕРШЁННОГО полного теста (`since`), а не от всех попыток за всё время:
 * важно, что осталось после последнего полного прогона.
 *
 * Здесь только чистые функции: их удобно проверять без Supabase и без сети.
 * Запросы к базе — в `mastery-source.ts`, маршрут — `routes/progress-mastery.ts`.
 */

/** Сколько верных подряд нужно, чтобы вопрос считался закрытым. */
export const MASTERED_STREAK = 2;

/** Полный тест узнаётся по названию («Полный тест · …», «… — полный тест»). */
export const FULL_TEST_TITLE = /(^|[\s·—–-])полный тест([\s·—–-]|$)/i;

/** Полный тест по предмету без темы: снимок не короче этого числа вопросов. */
export const FULL_TEST_MIN_QUESTIONS = 10;

export type AttemptInput = {
  id: string;
  test_id?: string | null;
  test_title?: string | null;
  subject_id?: string | null;
  topic_id?: string | null;
  status?: string | null;
  percent?: number | null;
  started_at?: string | null;
  finished_at?: string | null;
  question_ids?: string[];
};

export type AnswerEvent = {
  question_id?: string | null;
  is_correct?: boolean | null;
  at?: string | null;
  attempt_id?: string | null;
};

export type QuestionFact = {
  question_id: string;
  answered: number;
  correct: number;
  wrong: number;
  /** Верных подряд в конце временной линии (незавершённая серия). */
  streak: number;
  last_correct: boolean | null;
  last_answered_at: string | null;
  last_error_at: string | null;
  last_attempt_id: string | null;
};

const timeOf = (value: string | null | undefined): number => {
  const at = Date.parse(String(value || ""));
  return Number.isFinite(at) ? at : 0;
};

export function isFullTestAttempt(attempt: AttemptInput | null | undefined): boolean {
  if (!attempt?.id) return false;
  if (FULL_TEST_TITLE.test(String(attempt.test_title || ""))) return true;
  const questions = Array.isArray(attempt.question_ids) ? attempt.question_ids.length : 0;
  return !attempt.topic_id && questions >= FULL_TEST_MIN_QUESTIONS;
}

/**
 * Источник мастерства: последний завершённый полный тест; если полного прохода
 * ещё не было — последняя завершённая попытка (и это честно помечается kind).
 */
export function pickSourceAttempt(
  attempts: readonly AttemptInput[],
): { attempt: AttemptInput; kind: "full_test" | "latest_attempt" } | null {
  const usable = (attempts || []).filter(
    (attempt) =>
      attempt?.id
      && String(attempt.status || "submitted") === "submitted"
      && Boolean(attempt.finished_at || attempt.started_at),
  );
  if (!usable.length) return null;
  const latestFirst = [...usable].sort(
    (a, b) => timeOf(b.finished_at || b.started_at) - timeOf(a.finished_at || a.started_at),
  );
  const full = latestFirst.find((attempt) => isFullTestAttempt(attempt));
  if (full) return { attempt: full, kind: "full_test" };
  return { attempt: latestFirst[0], kind: "latest_attempt" };
}

/** Момент, с которого считается «что осталось после полного теста». */
export function attemptSince(attempt: AttemptInput | null | undefined): string | null {
  if (!attempt) return null;
  const value = attempt.finished_at || attempt.started_at || null;
  return value ? String(value) : null;
}

/** События ответов в хронологии: по времени попытки, затем по graded_at. */
export function sortAnswerEvents(events: readonly AnswerEvent[]): AnswerEvent[] {
  return (events || [])
    .map((event, index) => ({ event, index, at: timeOf(event.at) }))
    .sort((a, b) => a.at - b.at || a.index - b.index)
    .map((entry) => entry.event);
}

/**
 * Факты по вопросам: сколько раз верно/неверно, последняя ошибка, серия верных.
 * Неоценённые ответы (`is_correct = null`) не считаются ни верными, ни неверными
 * и не рвут серию — по ним просто нет факта.
 */
export function buildQuestionFacts(events: readonly AnswerEvent[]): Map<string, QuestionFact> {
  const facts = new Map<string, QuestionFact>();
  for (const event of sortAnswerEvents(events)) {
    const questionId = String(event.question_id || "");
    if (!questionId) continue;
    if (typeof event.is_correct !== "boolean") continue;
    const at = event.at ? String(event.at) : null;
    const fact = facts.get(questionId) || {
      question_id: questionId,
      answered: 0,
      correct: 0,
      wrong: 0,
      streak: 0,
      last_correct: null,
      last_answered_at: null,
      last_error_at: null,
      last_attempt_id: null,
    };
    fact.answered += 1;
    fact.last_correct = event.is_correct;
    fact.last_answered_at = at;
    fact.last_attempt_id = event.attempt_id ? String(event.attempt_id) : null;
    if (event.is_correct) {
      fact.correct += 1;
      fact.streak += 1;
    } else {
      fact.wrong += 1;
      fact.streak = 0;
      fact.last_error_at = at;
    }
    facts.set(questionId, fact);
  }
  return facts;
}

/** Ответы окна «после полного теста»: всё, что было раньше, уже неактуально. */
export function eventsSince(events: readonly AnswerEvent[], since: string | null | undefined): AnswerEvent[] {
  const border = timeOf(since);
  if (!border) return [...(events || [])];
  return (events || []).filter((event) => timeOf(event.at) >= border);
}

/** Серия верных, которую видно в окне «после полного теста». */
export function isMastered(fact: QuestionFact | null | undefined): boolean {
  return Boolean(fact && fact.last_correct === true && fact.streak >= MASTERED_STREAK);
}

/** Вопрос в отработке: последний ответ неверен или серия меньше двух верных. */
export function needsDrill(fact: QuestionFact | null | undefined): boolean {
  if (!fact || !fact.answered) return true;
  return !isMastered(fact);
}

export function daysSince(iso: string | null | undefined, now: string): number | null {
  const at = timeOf(iso);
  if (!at) return null;
  const base = timeOf(now) || Date.now();
  return Math.max(0, Math.floor((base - at) / 86_400_000));
}

export type DrillCandidate = {
  question_id: string;
  topic_id: string | null;
  topic_title: string | null;
  prompt: string | null;
  from_source: boolean;
  fact: QuestionFact;
};

export type DrillItem = DrillCandidate & {
  streak: number;
  wrong: number;
  correct: number;
  last_correct: boolean | null;
  last_answered_at: string | null;
  last_error_at: string | null;
  days_since: number | null;
  reason: string;
  priority: number;
};

/**
 * Очередь отработки: только реально незакрытые вопросы, давно не повторявшиеся
 * — первыми. `from_source` (ошибка в последнем полном тесте) даёт приоритет,
 * но не отменяет порядок по давности: сначала то, что дольше не трогали.
 */
export function buildDrillQueue(
  candidates: readonly DrillCandidate[],
  options: { now: string; limit?: number } = { now: new Date().toISOString() },
): DrillItem[] {
  const now = options.now;
  const limit = Math.max(1, Math.min(200, Math.trunc(Number(options.limit) || 50)));
  const items: DrillItem[] = [];
  for (const candidate of candidates || []) {
    const fact = candidate.fact;
    if (!needsDrill(fact)) continue;
    const days = daysSince(fact.last_answered_at, now);
    const priority =
      (days == null ? 0 : Math.min(days, 120)) * 10
      + (candidate.from_source ? 25 : 0)
      + Math.min(fact.wrong, 10) * 2
      - Math.min(fact.streak, 5);
    const reason = fact.last_correct === false
      ? `последний ответ неверен${candidate.from_source ? " (ошибка в полном тесте)" : ""}`
      : fact.streak > 0
        ? `серия ${fact.streak} из ${MASTERED_STREAK}: нужен ещё один верный подряд`
        : "вопрос ещё не отвечен после полного теста";
    items.push({
      ...candidate,
      streak: fact.streak,
      wrong: fact.wrong,
      correct: fact.correct,
      last_correct: fact.last_correct,
      last_answered_at: fact.last_answered_at,
      last_error_at: fact.last_error_at,
      days_since: days,
      reason,
      priority,
    });
  }
  items.sort(
    (a, b) =>
      (b.days_since ?? 0) - (a.days_since ?? 0)
      || Number(b.from_source) - Number(a.from_source)
      || b.wrong - a.wrong
      || a.question_id.localeCompare(b.question_id),
  );
  return items.slice(0, limit);
}

export type TopicStat = {
  topic_id: string;
  title: string;
  /** Освоенность набора вопросов темы из полного теста: 0..100. */
  percent: number;
  /** Доля неверных ответов в окне: 0..1 (null — ответов не было). */
  error_share: number | null;
  /** Сколько ответов-событий учтено (повторные ответы считаются). */
  answered: number;
  /** Сколько РАЗНЫХ вопросов темы затронуто ответами (для «отвечено N из M»). */
  answered_questions: number;
  correct: number;
  wrong: number;
  questions_in_source: number;
  weak_open: number;
  closed: number;
  mastered: number;
  last_answered_at: string | null;
  last_error_at: string | null;
};

/**
 * Освоенность темы по вопросам полного теста: закрытый вопрос = 1, «верный, но
 * без серии» = 0.5, ошибочный = 0. Знаменатель — вопросы темы в снимке полного
 * теста, чтобы процент не рос от простоя и не падал от новых неотвеченных тем.
 */
export function topicMastery(input: {
  topic_id: string;
  title: string;
  question_ids: readonly string[];
  source_weak: ReadonlySet<string>;
  facts: ReadonlyMap<string, QuestionFact>;
}): TopicStat {
  const ids = [...new Set((input.question_ids || []).map(String).filter(Boolean))];
  const denominator = ids.length;
  let score = 0;
  let answered = 0;
  let answeredQuestions = 0;
  let correct = 0;
  let wrong = 0;
  let weakOpen = 0;
  let closed = 0;
  let mastered = 0;
  let lastAnswered: string | null = null;
  let lastError: string | null = null;
  for (const id of ids) {
    const fact = input.facts.get(id);
    const fromSource = input.source_weak.has(id);
    if (!fact || !fact.answered) {
      // Вопросы снимка полного теста без ответа — тоже слабое место.
      if (fromSource) weakOpen += 1;
      continue;
    }
    answered += fact.answered;
    answeredQuestions += 1;
    correct += fact.correct;
    wrong += fact.wrong;
    if (timeOf(fact.last_answered_at) > timeOf(lastAnswered)) lastAnswered = fact.last_answered_at;
    if (timeOf(fact.last_error_at) > timeOf(lastError)) lastError = fact.last_error_at;
    if (isMastered(fact)) {
      mastered += 1;
      score += 1;
      if (fromSource && fact.last_correct === true) closed += 1;
    } else {
      // «Не закрыто из слабых полного теста» — чтобы сумма по темам сходилась
      // с summary.remaining; верный-но-без-серии в это число не входит.
      if (fromSource) weakOpen += 1;
      if (fact.last_correct === true) score += 0.5;
    }
  }
  const percent = denominator ? Math.round((score / denominator) * 100) : 0;
  return {
    topic_id: input.topic_id,
    title: input.title,
    percent,
    error_share: answered ? wrong / answered : null,
    answered,
    answered_questions: answeredQuestions,
    correct,
    wrong,
    questions_in_source: denominator,
    weak_open: weakOpen,
    closed,
    mastered,
    last_answered_at: lastAnswered,
    last_error_at: lastError,
  };
}

export type PlanAction = "trainer" | "drill" | "review";

export function ruDate(iso: string | null | undefined): string | null {
  const value = String(iso || "");
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  const [year, month, day] = value.slice(0, 10).split("-");
  return `${day}.${month}.${year}`;
}

/**
 * «Почему тема в плане» + действие. Правило, а не текст модели: доля ошибок и
 * дата последней попытки — факты, действие — детерминированный вывод из них.
 */
export function planActionFor(stat: TopicStat): { action: PlanAction; why: string } {
  const errors = stat.error_share == null ? null : Math.round(stat.error_share * 100);
  const date = ruDate(stat.last_answered_at);
  // «Отвечено N из M вопросов» — про вопросы, а не про число ответов: при
  // повторе одного вопроса `answered` (события) больше, чем вопросов, и
  // выходило «отвечено 8 из 6 вопросов».
  const touched = stat.answered_questions ?? stat.answered;
  const facts = [
    errors == null ? "ответов пока нет" : `доля ошибок ${errors}% (${stat.wrong} из ${stat.answered})`,
    date ? `последняя попытка ${date}` : "попыток не было",
    touched < stat.questions_in_source
      ? `отвечено ${touched} из ${stat.questions_in_source} вопросов теста`
      : null,
    // Без согласования числительного: «1 вопрос ещё ошибочны» читалось бы криво.
    stat.weak_open ? `ещё ошибочных вопросов: ${stat.weak_open}` : null,
  ].filter(Boolean).join(", ");
  if (stat.answered > 0 && stat.weak_open === 0 && stat.percent >= 80) {
    return { action: "review", why: `${facts} — материал закрыт, короткое повторение` };
  }
  if (stat.percent < 40 || (errors != null && errors >= 50)) {
    return { action: "drill", why: `${facts} — база не сформирована, отработка по вопросам` };
  }
  if (stat.weak_open === 0) {
    return { action: "review", why: `${facts} — остаточное повторение` };
  }
  return { action: "trainer", why: `${facts} — тренажёр по теме до двух верных подряд` };
}

export function subjectMasteryPercent(stats: readonly TopicStat[]): number {
  const graded = stats.filter((stat) => stat.questions_in_source > 0);
  if (!graded.length) return 0;
  return Math.round(graded.reduce((sum, stat) => sum + stat.percent, 0) / graded.length);
}
