/**
 * Агрегаты попыток тестов для кабинета преподавателя.
 *
 * Вынесено из маршрута, чтобы можно было проверить без Supabase: именно здесь
 * жил баг «Сдали 3 из 1 · 300% охват» — считались строки попыток, а не люди.
 */
export type AttemptLike = {
  user_id?: unknown;
  percent?: unknown;
  finished_at?: unknown;
};

/**
 * Завершённые попытки по студентам. Ключ — user_id, значение — лучший процент
 * (при max_attempts > 1 студент мог сдать несколько раз). Незавершённые
 * попытки и попытки без user_id не учитываются.
 */
export function finishedStudents(attempts: readonly AttemptLike[]): Map<string, number> {
  const best = new Map<string, number>();
  for (const attempt of attempts) {
    if (!attempt?.finished_at) continue;
    const userId = attempt.user_id == null ? "" : String(attempt.user_id);
    if (!userId) continue;
    const percent = Number(attempt.percent);
    const value = Number.isFinite(percent) ? percent : 0;
    const previous = best.get(userId);
    if (previous == null || value > previous) best.set(userId, value);
  }
  return best;
}
