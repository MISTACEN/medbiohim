/**
 * Режим «трудные карточки»: что считать тяжёлым для отдельного повторения.
 *
 * Правила намеренно простые и объяснимые студенту — это фильтр поверх той же
 * SM-2-колоды, а не второй алгоритм планирования:
 *
 * 1. `ease < 2.0` — оценка «Трудно»/«Снова» уже просадила карточку;
 * 2. `lapses > 0` или `reps = 0` при `reviewed_at` — был срыв, «Снова»
 *    сбросила серию;
 * 3. просрочка больше `HARD_OVERDUE_DAYS` дней — карточка давно ждала.
 *
 * Модуль без Hono/Supabase: тест (`workers/api/test/srs-hard-mode.test.js`)
 * импортирует его напрямую в Node, поэтому логика обязана совпадать с тем,
 * что реально отдаёт `/srs/due?mode=hard`.
 */
import { toEpoch } from "./shared.ts";

export const HARD_EASE_THRESHOLD = 2;
/** Сколько дней просрочки делают карточку «давно забытой». */
export const HARD_OVERDUE_DAYS = 14;
const DAY_SECONDS = 86_400;

export type HardCardRow = {
  ease?: number | string | null;
  reps?: number | string | null;
  lapses?: number | string | null;
  due_at?: string | null;
  reviewed_at?: string | null;
};

export type HardReason = "low_ease" | "lapses" | "reset" | "overdue";

/** Почему карточка попала в «трудные»; `null` — обычная. */
export function hardReason(row: HardCardRow, now: number): HardReason | null {
  const ease = Number(row.ease ?? 2.5);
  if (Number.isFinite(ease) && ease < HARD_EASE_THRESHOLD) return "low_ease";

  const lapses = Number(row.lapses ?? 0);
  if (Number.isFinite(lapses) && lapses > 0) return "lapses";

  // Срыв после повтора: серия сброшена в 0, но карточка не новая.
  const reps = Number(row.reps ?? 0);
  if (reps === 0 && row.reviewed_at) return "reset";

  const dueAt = toEpoch(row.due_at, now);
  if (dueAt < now - HARD_OVERDUE_DAYS * DAY_SECONDS) return "overdue";

  return null;
}

export function isHardCard(row: HardCardRow, now: number): boolean {
  return hardReason(row, now) !== null;
}

export function selectHardCards<T extends HardCardRow>(rows: T[], now: number): T[] {
  return rows.filter((row) => isHardCard(row, now));
}

/** «Трудных N из M»: N — тяжёлые, M — вся колода в выбранном срезе. */
export function hardStats(rows: HardCardRow[], now: number): { count: number; total: number } {
  let count = 0;
  for (const row of rows) {
    if (isHardCard(row, now)) count += 1;
  }
  return { count, total: rows.length };
}
