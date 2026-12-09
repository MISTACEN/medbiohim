import type { StudyMastery } from "./mastery-plan";

/**
 * Кэш «плана дня» (Ф6-02): время сборки, TTL и признак устаревания.
 *
 * План отработки — дорогой серверный расчёт (`/progress/mastery`), и до этой
 * точки он запрашивался при каждом монтировании: возврат на /study или
 * переключение чипа-якоря стоили ещё одного запроса. Здесь только кэш и
 * арифметика давности — сети нет, поэтому функции чистые и тестируемые.
 *
 * Правило: TTL — граница «данные ещё свежие», а не обещание, что сервер
 * ничего не менял. Просроченный снимок остаётся на экране (план не мигает),
 * но рядом появляется «данные старше минуты» и кнопка «Обновить».
 */

/** Сколько снимок плана считается свежим. */
export const PLAN_TTL_MS = 60_000;

export type CacheEntry<T> = {
  data: T;
  /** Время сборки, мс. */
  at: number;
};

export type TtlCache<T> = {
  ttlMs: number;
  /** Свежая запись или null. */
  get(key: string, now?: number): CacheEntry<T> | null;
  /** Запись без проверки TTL (устаревшую показываем, но помечаем). */
  peek(key: string): CacheEntry<T> | null;
  set(key: string, data: T, at?: number): CacheEntry<T>;
  delete(key: string): void;
  clear(): void;
};

export function createTtlCache<T>(ttlMs: number = PLAN_TTL_MS): TtlCache<T> {
  const store = new Map<string, CacheEntry<T>>();
  return {
    ttlMs,
    get(key, now = Date.now()) {
      const entry = store.get(key);
      if (!entry) return null;
      return isStale(entry.at, now, ttlMs) ? null : entry;
    },
    peek(key) {
      return store.get(key) ?? null;
    },
    set(key, data, at = Date.now()) {
      const entry: CacheEntry<T> = { data, at };
      store.set(key, entry);
      return entry;
    },
    delete(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

/** Прошло ли больше TTL с момента сборки. */
export function isStale(at: number | null | undefined, now = Date.now(), ttlMs: number = PLAN_TTL_MS): boolean {
  if (!at || !Number.isFinite(at)) return true;
  return now - at > ttlMs;
}

/** «собрано в 14:32» — локальное время, без Intl (SSR и клиент совпадают). */
export function fmtBuildTime(at: number | null | undefined): string {
  if (!at || !Number.isFinite(at)) return "—";
  const date = new Date(at);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** Чем один снимок плана отличается от другого: сервер говорит это `generated_at`/`since`. */
export function planFingerprint(data: { generated_at?: string | null; since?: string | null; source_attempt_id?: string | null } | null): string {
  if (!data) return "";
  return `${data.generated_at ?? ""}|${data.since ?? ""}|${data.source_attempt_id ?? ""}`;
}

/**
 * Общий кэш плана дня: один экземпляр на вкладку, а не на компонент.
 *
 * Раньше кэш жил внутри `TodayPlan`, поэтому «Обновить» в шапке /study не мог
 * его сбросить: новый снимок академики и отработок приходил, а план оставался
 * прежним до истечения TTL. Теперь инвалидация — часть lib, и хаб зовёт её
 * вместе с остальными источниками.
 */
export const todayPlanCache = createTtlCache<StudyMastery>(PLAN_TTL_MS);

/** Сброс кэша плана: явное «обновить», смена состава ДЗ/отработок, тесты. */
export function resetTodayPlanCache(): void {
  todayPlanCache.clear();
}
