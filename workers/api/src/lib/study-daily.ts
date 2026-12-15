/**
 * Дневная сводка учёбы: серия дней, цель по вопросам и XP за ответы.
 *
 * Все три величины считаются из уже существующих таблиц, без новой таблицы
 * прогресса:
 *   – серия     — дни, когда была попытка теста (test_attempts.started_at) или
 *                 повторение карточки (activity_events.kind = 'srs_review');
 *   – цель      — ответы за сегодня (test_answers с graded_at за сегодня);
 *   – XP        — те же ответы с учётом вердикта: верный дороже неверного.
 *
 * Правила здесь чистые, без БД: так их можно проверить тестом (пропуск дня,
 * полночь, повторный показ эталона) и переиспользовать в маршруте.
 *
 * Границы дня — UTC, как и во всех остальных расчётах воркера (`isoToday`).
 */

export const DAILY_GOAL_OPTIONS = [10, 20, 40] as const;
export const DEFAULT_DAILY_GOAL = 20;

/** XP за вопрос: верный ответ даёт больше, неверный — небольшой след усилия. */
export const XP_CORRECT = 10;
export const XP_WRONG = 2;

/** Глубина серии: больше года подряд не считаем, запрос не должен расти вечно. */
export const STREAK_HISTORY_DAYS = 366;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** ISO-время → «YYYY-MM-DD» (UTC). Пустая строка для мусора. */
export function dayKey(value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

/** Сдвиг дня «YYYY-MM-DD» на delta суток (UTC, без DST-сюрпризов). */
export function shiftDay(day: string, delta: number): string {
  const [year, month, date] = day.split("-").map(Number);
  if (!year || !month || !date) return day;
  const value = new Date(Date.UTC(year, month - 1, date));
  value.setUTCDate(value.getUTCDate() + delta);
  return value.toISOString().slice(0, 10);
}

/** Начало дня в ISO — единая граница окна для PostgREST-фильтра. */
export function dayStartIso(day: string): string {
  return `${day}T00:00:00.000Z`;
}

/** Понедельник 00:00 UTC текущей недели (окно XP «за неделю»). */
export function weekStartDay(now: Date): string {
  const today = dayKey(now);
  const weekday = new Date(`${today}T00:00:00.000Z`).getUTCDay(); // 0=вс … 6=сб
  return shiftDay(today, -((weekday + 6) % 7));
}

/** Допустимая цель: только 10/20/40; всё остальное — не ошибка ввода, а дефолт. */
export function normalizeDailyGoal(value: unknown): number | null {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  return (DAILY_GOAL_OPTIONS as readonly number[]).includes(numeric) ? numeric : null;
}

export function dailyGoalOrDefault(value: unknown): number {
  return normalizeDailyGoal(value) ?? DEFAULT_DAILY_GOAL;
}

export type DailyProgress = {
  target: number;
  /** Сколько вопросов отвечено сегодня (может быть больше цели). */
  answered: number;
  /** Сколько из них засчитано в кольцо — не больше цели. */
  counted: number;
  remaining: number;
  percent: number;
  met: boolean;
};

/**
 * Прогресс кольца. `answered` не обрезается — студент видит реальное число,
 * но процент и «осталось» упираются в цель: перевыполнение не даёт 130 %.
 */
export function dailyProgress(answered: number, goal: number): DailyProgress {
  const target = dailyGoalOrDefault(goal);
  const total = Math.max(0, Math.floor(Number(answered) || 0));
  const counted = Math.min(total, target);
  return {
    target,
    answered: total,
    counted,
    remaining: Math.max(0, target - total),
    percent: target > 0 ? Math.round((counted / target) * 100) : 0,
    met: total >= target,
  };
}

export type StreakSummary = {
  current: number;
  longest: number;
  /** Был ли уже учебный день сегодня — для «сегодня ещё не занимался». */
  today_active: boolean;
  last_active: string | null;
};

/**
 * Серия по множеству активных дней.
 *
 * Пропущенный день рвёт серию — но только вчерашний, а не сегодняшний:
 * до вечера «сегодня ещё не занимался» не должно обнулять счётчик. Поэтому
 * если сегодня активности нет, отсчёт идёт от вчера, а `today_active` = false.
 */
export function computeStreak(activeDays: Iterable<string>, today: string): StreakSummary {
  const days = new Set<string>();
  for (const raw of activeDays) {
    const key = String(raw || "").slice(0, 10);
    if (DAY_RE.test(key) && key <= today) days.add(key);
  }

  const todayActive = days.has(today);
  let cursor = todayActive ? today : shiftDay(today, -1);
  let current = 0;
  while (days.has(cursor) && current < STREAK_HISTORY_DAYS * 10) {
    current += 1;
    cursor = shiftDay(cursor, -1);
  }

  let longest = 0;
  let run = 0;
  let previous = "";
  for (const day of [...days].sort()) {
    run = previous && shiftDay(previous, 1) === day ? run + 1 : 1;
    if (run > longest) longest = run;
    previous = day;
  }

  const sorted = [...days].sort();
  return {
    current,
    longest: Math.max(longest, current),
    today_active: todayActive,
    last_active: sorted.length ? sorted[sorted.length - 1] : null,
  };
}

export type AnswerRow = {
  attempt_id?: string | null;
  question_id?: string | null;
  answer_text?: string | null;
  is_correct?: boolean | null;
  grading_status?: string | null;
};

/** Реальный ответ: пустая строка/null — это «эталон посмотрел», а не ответ. */
function hasRealAnswer(row: AnswerRow): boolean {
  if (typeof row.answer_text !== "string") {
    return row.answer_text !== null && row.answer_text !== undefined;
  }
  return row.answer_text.trim().length > 0;
}

/** Ответ не должен стоить XP, пока вердикта нет (pending/error/не проверено). */
function verdictOf(row: AnswerRow): boolean | null {
  if (row.is_correct === true) return true;
  if (row.is_correct === false) return false;
  return null;
}

export function xpForAnswer(row: AnswerRow): number {
  if (!hasRealAnswer(row)) return 0;
  const verdict = verdictOf(row);
  if (verdict === true) return XP_CORRECT;
  if (verdict === false) return XP_WRONG;
  return 0;
}

export type AnswerStats = {
  answered: number;
  correct: number;
  wrong: number;
  xp: number;
};

/**
 * Сводка по ответам дня.
 *
 * Ключ — попытка+вопрос: повторное сохранение того же ответа (пересохранение,
 * повторный просмотр разбора) не добавляет ни вопроса, ни XP. Строки без
 * ответа (показ эталона) в счёт не идут вовсе.
 */
export function summarizeAnswers(rows: AnswerRow[]): AnswerStats {
  const unique = new Map<string, AnswerRow>();
  for (const row of rows) {
    if (!row || !hasRealAnswer(row)) continue;
    const question = String(row.question_id || "");
    if (!question) continue;
    const key = `${String(row.attempt_id || "")}:${question}`;
    unique.set(key, row); // последняя запись побеждает: перепроверка обновляет вердикт
  }

  let correct = 0;
  let wrong = 0;
  let xp = 0;
  for (const row of unique.values()) {
    const points = xpForAnswer(row);
    xp += points;
    const verdict = verdictOf(row);
    if (verdict === true) correct += 1;
    else if (verdict === false) wrong += 1;
  }

  return { answered: unique.size, correct, wrong, xp };
}

/** Дни активности из попыток и событий SRS — вход для computeStreak. */
export function activeDaysFrom(
  attempts: Array<{ started_at?: string | null; max_score?: unknown; score?: unknown }>,
  events: Array<{ kind?: string | null; created_at?: string | null }>,
): Set<string> {
  const days = new Set<string>();
  for (const attempt of attempts || []) {
    // Пустая попытка (start → finish без ответов) днём учёбы не считается: иначе
    // серию можно было бы держать, нажимая «начать» и закрывая тест. Ненулевой
    // максимум значит, что хоть что-то оценивалось. Если поля нет вовсе (старые
    // выборки, которые его не тянули), считаем как раньше — по факту попытки.
    if (attempt?.max_score !== undefined && Number(attempt.max_score ?? 0) <= 0) continue;
    const day = dayKey(attempt?.started_at);
    if (day) days.add(day);
  }
  for (const event of events || []) {
    if (String(event?.kind || "") !== "srs_review") continue;
    const day = dayKey(event?.created_at);
    if (day) days.add(day);
  }
  return days;
}
