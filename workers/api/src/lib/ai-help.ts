/**
 * Полезность ИИ-разбора: «открыл совет → дошёл до верного ответа» (Том III, MVP).
 *
 * Зачем: журнал знает, сколько раз модель позвали, но не знает, помогло ли.
 * Метрика простая и честная: берём вопросы, по которым студент открывал разбор
 * (`POST /ai/explain`), и смотрим, ответил ли он на этот вопрос верно **после**
 * разбора. Если ответа после разбора не было — вопрос не считается ниуспехом,
 * ни провалом, он попадает в «ещё не проверено».
 *
 * Дубли схлопываются по паре (студент, вопрос): если один и тот же разбор
 * открывали десять раз, это один вопрос, а не десять успехов.
 *
 * Здесь только арифметика: строки достаёт маршрут админской сводки.
 */

export type ExplainCallRow = {
  user_id?: string | null;
  question_id?: string | null;
  created_at?: string | null;
};

export type AnswerRow = {
  user_id?: string | null;
  question_id?: string | null;
  is_correct?: boolean | null;
  answered_at?: string | null;
};

export type ExplainHelpfulness = {
  /** Сколько пар (студент, вопрос) открывали разбор. */
  calls: number;
  /** Из них ответили верно после разбора. */
  helped: number;
  /** Ответили (как угодно) после разбора — база для процента. */
  checked: number;
  /** Доля успеха среди тех, кто ответил; null — отвечать ещё не начали. */
  rate: number | null;
};

const time = (value: unknown): number => {
  const parsed = Date.parse(String(value || ""));
  return Number.isFinite(parsed) ? parsed : NaN;
};

/**
 * Считает полезность.
 *
 * `calls` — строки из журнала ИИ (маршрут `/ai/explain`), `answers` — ответы
 * студентов по тем же вопросам. Порядок в массивах не важен.
 */
export function explainHelpfulness(calls: ExplainCallRow[], answers: AnswerRow[]): ExplainHelpfulness {
  // Первый разбор на пару (студент, вопрос): раньше всего — самый важный.
  const firstCall = new Map<string, number>();
  for (const row of calls || []) {
    const user = String(row?.user_id || "");
    const question = String(row?.question_id || "");
    const at = time(row?.created_at);
    if (!user || !question || !Number.isFinite(at)) continue;
    const key = `${user}:${question}`;
    const previous = firstCall.get(key);
    if (previous === undefined || at < previous) firstCall.set(key, at);
  }

  // Первый ответ на пару после разбора: более поздние ответы не пересчитывают исход.
  const firstAnswerAfter = new Map<string, { at: number; correct: boolean }>();
  for (const row of answers || []) {
    const user = String(row?.user_id || "");
    const question = String(row?.question_id || "");
    const at = time(row?.answered_at);
    if (!user || !question || !Number.isFinite(at)) continue;
    const key = `${user}:${question}`;
    const callAt = firstCall.get(key);
    if (callAt === undefined || at <= callAt) continue;
    const previous = firstAnswerAfter.get(key);
    if (previous === undefined || at < previous.at) {
      firstAnswerAfter.set(key, { at, correct: row.is_correct === true });
    }
  }

  const callsCount = firstCall.size;
  let helped = 0;
  for (const value of firstAnswerAfter.values()) if (value.correct) helped += 1;
  const checked = firstAnswerAfter.size;
  return {
    calls: callsCount,
    helped,
    checked,
    rate: checked ? Math.round((helped / checked) * 100) : null,
  };
}
