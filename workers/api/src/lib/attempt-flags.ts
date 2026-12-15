/**
 * Признаки попытки теста (Том V, история).
 *
 * Пустая попытка — начатая и закрытая без единого ответа: `max_score` у неё ноль,
 * и в истории она читается как «тест сдан на 0 %». Это не провал, а «не начинал»,
 * поэтому истории нужен явный флаг, а не догадка по проценту.
 */
export type AttemptLike = { max_score?: unknown; score?: unknown; status?: unknown };

export function isEmptyAttempt(row: AttemptLike | null | undefined): boolean {
  if (!row) return true;
  const max = Number(row.max_score ?? 0);
  const score = Number(row.score ?? 0);
  // Ноль максимума — ничего не оценивалось. Ноль баллов при ненулевом максимуме —
  // честный провал, он пустым не считается.
  return max <= 0 && score <= 0;
}
