/** У-780: в контрольном режиме и на экзамене назад нельзя — только вперёд. */
export function isNavLocked(experience: string | undefined, stats: unknown): boolean {
  return (experience === "control" || experience === "exam") && stats == null;
}

/**
 * Куда можно перейти: число или функция от текущего индекса; зажат в границы.
 * null — переход запрещён (назад в заблокированном режиме).
 */
export function clampNavIndex(prev: number, next: number | ((prev: number) => number), length: number, locked: boolean): number | null {
  const resolved = typeof next === "function" ? next(prev) : next;
  const clamped = Math.max(0, Math.min(length - 1, Math.round(Number(resolved) || 0)));
  if (locked && clamped < prev) return null;
  return clamped;
}
