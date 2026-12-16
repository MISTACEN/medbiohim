/**
 * У-777 «Адаптивный планировщик»: что повторить сегодня, чтобы не забыть к
 * зачёту. Чистая функция без сети: приоритет — просроченные карточки, затем
 * те, где студент ошибался чаще, затем давно не повторённые.
 */

export type PlannerCard = {
  id: string;
  /** Когда карточка положена к повторению (YYYY-MM-DD или ISO). */
  dueAt?: string | null;
  /** Когда последний раз повторяли (YYYY-MM-DD или ISO). */
  lastReviewAt?: string | null;
  stability?: number | null;
  difficulty?: number | null;
  /** Число ошибок по карточке; если нет — считается по `reviews`. */
  lapses?: number | null;
};

export type PlannerReview = {
  cardId: string;
  at?: string | null;
  correct?: boolean | null;
};

export type PlanTodayInput = {
  cards: readonly PlannerCard[];
  reviews?: readonly PlannerReview[];
  /** Сегодняшняя дата: YYYY-MM-DD, ISO или Date. */
  today: string | Date;
  budgetMinutes?: number;
  secondsPerCard?: number;
};

export type PlannerPick = {
  cardId: string;
  reason: string;
};

export type PlanTodayResult = {
  picks: PlannerPick[];
  /** Сколько минут займёт подборка при `secondsPerCard`. */
  minutes: number;
  /** Сколько карточек просрочено всего (даже если не влезли в бюджет). */
  overdue: number;
};

function toYmd(value: string | Date | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
    if (match) return `${match[1]}-${match[2]}-${match[3]}`;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : toYmd(parsed);
  }
  if (Number.isNaN(value.getTime())) return null;
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

function dayNumber(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

function pluralRu(n: number, forms: [string, string, string]): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last > 1 && last < 5) return forms[1];
  if (last === 1) return forms[0];
  return forms[2];
}

type Internal = {
  id: string;
  overdue: boolean;
  overdueDays: number;
  lapses: number;
  daysSinceReview: number;
  dueKey: string | null;
  index: number;
};

/**
 * Собирает план на сегодня.
 *
 * Приоритет: (1) просроченные (`dueAt < today`), сначала самые давние;
 * (2) с наибольшим числом ошибок (`lapses` или ошибки в `reviews`);
 * (3) дольше всех не повторённые. В подборку входит не больше
 * `budgetMinutes * 60 / secondsPerCard` карточек.
 */
export function planToday({
  cards,
  reviews = [],
  today,
  budgetMinutes = 20,
  secondsPerCard = 40,
}: PlanTodayInput): PlanTodayResult {
  const todayYmd = toYmd(today);
  if (!todayYmd || !cards || cards.length === 0) {
    return { picks: [], minutes: 0, overdue: 0 };
  }

  const todayNum = dayNumber(todayYmd);
  const mistakes = new Map<string, number>();
  for (const review of reviews ?? []) {
    if (!review?.cardId || review.correct !== false) continue;
    mistakes.set(String(review.cardId), (mistakes.get(String(review.cardId)) ?? 0) + 1);
  }

  const items: Internal[] = cards.map((card, index) => {
    const id = String(card?.id ?? "").trim();
    const dueKey = toYmd(card?.dueAt ?? null);
    const lastKey = toYmd(card?.lastReviewAt ?? null);
    const overdue = dueKey !== null && dueKey < todayYmd;
    const overdueDays = dueKey !== null ? Math.max(0, todayNum - dayNumber(dueKey)) : 0;
    const lapses = Math.max(
      Number.isFinite(Number(card?.lapses)) ? Number(card?.lapses) : 0,
      mistakes.get(id) ?? 0,
    );
    const daysSinceReview = lastKey !== null ? Math.max(0, todayNum - dayNumber(lastKey)) : 3650;
    return { id, overdue, overdueDays, lapses, daysSinceReview, dueKey, index };
  });

  const overdue = items.filter((item) => item.overdue).length;
  const sorted = [...items].sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    if (a.overdue && b.overdue && a.overdueDays !== b.overdueDays) return b.overdueDays - a.overdueDays;
    if (a.lapses !== b.lapses) return b.lapses - a.lapses;
    if (a.daysSinceReview !== b.daysSinceReview) return b.daysSinceReview - a.daysSinceReview;
    if ((a.dueKey ?? "9999") !== (b.dueKey ?? "9999")) return (a.dueKey ?? "9999").localeCompare(b.dueKey ?? "9999");
    return a.index - b.index;
  });

  const perCard = Number.isFinite(secondsPerCard) && secondsPerCard > 0 ? secondsPerCard : 40;
  const budget = Number.isFinite(budgetMinutes) && budgetMinutes > 0 ? budgetMinutes : 0;
  const limit = Math.floor((budget * 60) / perCard);

  const picks: PlannerPick[] = sorted.slice(0, Math.max(0, limit)).map((item) => ({
    cardId: item.id,
    reason: reasonFor(item),
  }));

  const minutes = Math.round(((picks.length * perCard) / 60) * 10) / 10;
  return { picks, minutes, overdue };
}

function reasonFor(item: Internal): string {
  if (item.overdue) {
    return item.lapses >= 2 ? `просрочено, ошибался ${item.lapses} ${pluralRu(item.lapses, ["раз", "раза", "раз"])}` : "просрочено";
  }
  if (item.lapses >= 2) return `ошибался ${item.lapses} ${pluralRu(item.lapses, ["раз", "раза", "раз"])}`;
  if (item.daysSinceReview >= 7) return "давно не повторяли";
  if (item.dueKey === null || item.daysSinceReview >= 3650) return "давно не повторяли";
  return "пора повторить";
}
