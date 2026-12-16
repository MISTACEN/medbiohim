/**
 * Шкала лиги: очки за события, уровни и границы недели.
 *
 * Вынесено из `routes/league.ts`, чтобы ту же шкалу могла брать BFF
 * `/study/overview` (У-223) без импорта роута: роут тянет Hono, Redis и
 * Supabase, а модуль — чистая арифметика без зависимостей. Любая правка весов
 * или порогов теперь одна на `/league` и на сводку.
 */

/** Вес события в очках: тесты и отработки — дороже, повторения — чаще. */
export const KIND_POINTS: Record<string, number> = {
  test_finished: 10,
  assignment_updated: 8,
  homework_marked: 5,
  srs_review: 2,
  lecture_opened: 2,
  quest_chest: 3,
  tutor_message: 1,
};

/** Лиги по порогам очков за неделю (Duolingo-стиль). */
export const TIERS = [
  { name: "Алмаз", min: 420 },
  { name: "Платина", min: 260 },
  { name: "Золото", min: 140 },
  { name: "Серебро", min: 60 },
  { name: "Бронза", min: 1 },
] as const;

/** Понедельник 00:00 UTC текущей недели (единое окно для всех пользователей). */
export function weekStartUtc(now = new Date()): string {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = date.getUTCDay(); // 0=вс … 6=сб
  const shift = (day + 6) % 7; // пн = 0
  date.setUTCDate(date.getUTCDate() - shift);
  return date.toISOString();
}

export function tierFor(points: number): { name: string; min: number } | null {
  for (const tier of TIERS) {
    if (points >= tier.min) return tier;
  }
  return null;
}

// TIERS идут от старшей к младшей: ближайшая сверху — последняя, чей порог
// больше набранных очков. Раньше функция возвращала «Серебро» любому, у кого
// есть хотя бы одно очко, и подсказка в интерфейсе врала.
export function nextTierFor(points: number): { name: string; min: number } | null {
  let next: { name: string; min: number } | null = null;
  for (const tier of TIERS) {
    if (tier.min > points) next = tier;
  }
  return next;
}

/** Уровень и ближайшая следующая лига — одна шкала для `/league` и BFF. */
export function leagueStanding(points: number): {
  league: string;
  next: { name: string; min: number } | null;
} {
  const tier = tierFor(points);
  const next = nextTierFor(points);
  return { league: tier?.name || "Бронза", next };
}
