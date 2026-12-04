"use client";

/**
 * B-238: данные правой колонки «Учёбы» одним заходом.
 *
 * Раньше каждый из девяти блоков (присутствие, серия, цели, значки, лига,
 * лента, SRS-сводка, карточка дня) монтировал собственный `useEffect` и
 * запускал запросы каскадом: пока грузился один, остальные ждали монтирования.
 * Теперь все запросы стартуют одновременно, только после готовности сессии
 * (B-236), а повторы в пределах TTL и двойной вызов эффекта в StrictMode
 * склеиваются общим in-flight кэшем.
 *
 * Каждый блок получает свой срез, поэтому медленный /league не задерживает
 * серию дней и цели: срезы обновляются независимо.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getAchievements,
  getDailyQuests,
  getPresenceCount,
  getRecentActivity,
  getStudyStreak,
  getStudySummary,
  getWeeklyLeague,
  presenceHeartbeat,
  type ActivityEvent,
  type Badge,
  type DailyChest,
  type DailyQuest,
  type StudyDailySummary,
  type StudyStreak,
  type WeeklyLeague,
} from "@/lib/api/misc";
import { getLeague, srsDue, srsSummary, type LeagueData, type SrsCard, type SrsSummary } from "@/lib/features-api";
import { describeApiError } from "@/lib/errors";
import type { ApiResult } from "@/lib/api/types";

export type AsideSlice<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
};

export type StudyPresence = { count: number; available: boolean };
export type StudyQuests = { quests: DailyQuest[]; done: number; chest: DailyChest | null };
export type StudyBadges = { badges: Badge[]; earned: number };
export type StudyLeague = { league: LeagueData | null; group: WeeklyLeague | null };

export type StudyAside = {
  presence: AsideSlice<StudyPresence>;
  summary: AsideSlice<StudyDailySummary>;
  streak: AsideSlice<StudyStreak>;
  quests: AsideSlice<StudyQuests>;
  badges: AsideSlice<StudyBadges>;
  league: AsideSlice<StudyLeague>;
  activity: AsideSlice<ActivityEvent[]>;
  srs: AsideSlice<SrsSummary>;
  card: AsideSlice<SrsCard>;
};

export type UseStudyAsideResult = StudyAside & {
  /** Хоть один срез ещё грузится. */
  loading: boolean;
  reload: () => void;
};

/** Свежесть общего кэша: переход по странице туда-обратно не должен стрелять заново. */
const CACHE_TTL_MS = 30_000;
const inflight = new Map<string, { at: number; promise: Promise<ApiResult<unknown>> }>();

/** Склеивает одновременные и повторные вызовы одного и того же запроса. */
function shared<T>(key: string, factory: () => Promise<ApiResult<T>>): Promise<ApiResult<T>> {
  const cached = inflight.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.promise as Promise<ApiResult<T>>;
  const promise = factory().catch((cause: unknown) => {
    inflight.delete(key);
    throw cause;
  });
  inflight.set(key, { at: Date.now(), promise: promise as Promise<ApiResult<unknown>> });
  return promise;
}

/** Сброс кэша правой колонки (тесты и кнопка «обновить»). */
export function resetStudyAsideCache(prefix = ""): void {
  for (const key of [...inflight.keys()]) {
    if (!prefix || key.startsWith(prefix)) inflight.delete(key);
  }
}

function emptySlice<T>(loading: boolean): AsideSlice<T> {
  return { data: null, loading, error: null };
}

function emptyAside(loading: boolean): StudyAside {
  return {
    presence: emptySlice(loading),
    summary: emptySlice(loading),
    streak: emptySlice(loading),
    quests: emptySlice(loading),
    badges: emptySlice(loading),
    league: emptySlice(loading),
    activity: emptySlice(loading),
    srs: emptySlice(loading),
    card: emptySlice(loading),
  };
}

function apiError(result: ApiResult<unknown>): string {
  return result.ok ? "" : describeApiError(result.error);
}

function presenceOf(result: ApiResult<{ count?: number; available?: boolean }>): AsideSlice<StudyPresence> {
  return result.ok
    ? { data: { count: Number(result.data?.count || 0), available: Boolean(result.data?.available) }, loading: false, error: null }
    : { data: null, loading: false, error: apiError(result) };
}

export function useStudyAside(options: { enabled: boolean; userId: string | null }): UseStudyAsideResult {
  const { enabled, userId } = options;
  const [aside, setAside] = useState<StudyAside>(() => emptyAside(enabled));
  const [tick, setTick] = useState(0);
  const alive = useRef(true);

  const reload = useCallback(() => {
    if (userId) resetStudyAsideCache(`aside:${userId}:`);
    setTick((n) => n + 1);
  }, [userId]);

  useEffect(() => {
    alive.current = true;
    if (!enabled || !userId) {
      setAside(emptyAside(false));
      return () => { alive.current = false; };
    }

    const scope = `aside:${userId}:`;
    setAside(emptyAside(true));

    const apply = <T,>(key: keyof StudyAside, result: ApiResult<T>, pick: (data: T) => unknown) => {
      if (!alive.current) return;
      setAside((current) => {
        const slice = result.ok
          ? { data: pick(result.data), loading: false, error: null }
          : { data: null, loading: false, error: apiError(result) };
        return { ...current, [key]: slice } as StudyAside;
      });
    };

    // Все обращения стартуют в одном тике: это одна волна вместо девяти.
    void shared(`${scope}presence`, async () => {
      await presenceHeartbeat();
      return getPresenceCount();
    }).then((result) => { if (alive.current) setAside((c) => ({ ...c, presence: presenceOf(result) })); })
      .catch(() => { if (alive.current) setAside((c) => ({ ...c, presence: { data: null, loading: false, error: "NETWORK" } })); });

    void shared(`${scope}summary`, () => getStudySummary())
      .then((result) => apply<StudyDailySummary>("summary", result, (data) => data))
      .catch(() => { if (alive.current) setAside((c) => ({ ...c, summary: { data: null, loading: false, error: "NETWORK" } })); });

    void shared(`${scope}streak`, () => getStudyStreak())
      .then((result) => apply<StudyStreak>("streak", result, (data) => data))
      .catch(() => { if (alive.current) setAside((c) => ({ ...c, streak: { data: null, loading: false, error: "NETWORK" } })); });

    void shared(`${scope}quests`, () => getDailyQuests())
      .then((result) => apply<{ quests?: DailyQuest[]; done?: number; chest?: DailyChest }>("quests", result, (data) => ({
        quests: Array.isArray(data?.quests) ? data.quests : [],
        done: Number(data?.done || 0),
        chest: data?.chest ?? null,
      })))
      .catch(() => { if (alive.current) setAside((c) => ({ ...c, quests: { data: null, loading: false, error: "NETWORK" } })); });

    void shared(`${scope}badges`, () => getAchievements())
      .then((result) => apply<{ badges?: Badge[]; earned?: number }>("badges", result, (data) => ({
        badges: Array.isArray(data?.badges) ? data.badges : [],
        earned: Number(data?.earned || 0),
      })))
      .catch(() => { if (alive.current) setAside((c) => ({ ...c, badges: { data: null, loading: false, error: "NETWORK" } })); });

    void shared(`${scope}league`, async () => {
      const [league, group] = await Promise.all([getLeague(), getWeeklyLeague()]);
      return league.ok
        ? { ok: true as const, data: { league: league.data, group: group.ok ? group.data : null }, requestId: league.requestId }
        : league;
    })
      .then((result) => apply<StudyLeague>("league", result, (data) => data))
      .catch(() => { if (alive.current) setAside((c) => ({ ...c, league: { data: null, loading: false, error: "NETWORK" } })); });

    void shared(`${scope}activity`, () => getRecentActivity(10))
      .then((result) => apply<{ items?: ActivityEvent[] }>("activity", result, (data) => (Array.isArray(data?.items) ? data.items : [])))
      .catch(() => { if (alive.current) setAside((c) => ({ ...c, activity: { data: null, loading: false, error: "NETWORK" } })); });

    void shared(`${scope}srs`, () => srsSummary())
      .then((result) => apply<SrsSummary>("srs", result, (data) => data))
      .catch(() => { if (alive.current) setAside((c) => ({ ...c, srs: { data: null, loading: false, error: "NETWORK" } })); });

    void shared(`${scope}card`, () => srsDue(1))
      .then((result) => apply<{ items?: SrsCard[] }>("card", result, (data) => data?.items?.[0] ?? null))
      .catch(() => { if (alive.current) setAside((c) => ({ ...c, card: { data: null, loading: false, error: "NETWORK" } })); });

    return () => { alive.current = false; };
  }, [enabled, userId, tick]);

  // Присутствие должно обновляться, пока вкладка открыта: сервер считает
  // активными тех, кто отметился за последние 2 минуты. Остальные блоки
  // правой колонки повторно не грузим — только сердцебиение и счётчик.
  useEffect(() => {
    if (!enabled || !userId) return;
    const scope = `aside:${userId}:`;
    const timer = setInterval(() => {
      void shared(`${scope}presence`, async () => {
        await presenceHeartbeat();
        return getPresenceCount();
      }).then((result) => {
        if (alive.current) setAside((current) => ({ ...current, presence: presenceOf(result) }));
      }).catch(() => {});
    }, 60_000);
    return () => clearInterval(timer);
  }, [enabled, userId, tick]);

  const loading = Object.values(aside).some((slice) => slice.loading);
  return { ...aside, loading, reload };
}
