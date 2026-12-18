import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * B-236: при истёкшем токене /study выпускала 15+ защищённых запросов до того,
 * как AuthProvider узнавал сессию. Гейт useStudySession должен держать все
 * источники (прогресс, ленту, правую колонку) закрытыми, пока статус
 * «проверяем» или «гость», и открывать их ровно один раз после входа.
 *
 * B-238: девять блоков правой колонки стартуют одной волной; медленный /league
 * не задерживает серию и карточки, а повторный монтаж не дублирует запросы.
 */

let auth: { user: { id: string; groupId?: string } | null; loading: boolean } = { user: null, loading: true };

/** Мутабельный снимок ленты/отработок: тесты У-213 меняют его, чтобы проверить инвалидацию плана. */
let agendaState: {
  agenda: unknown[];
  assignments: Array<{ id: string; status: string }>;
  fetchedAt: number;
} = { agenda: [], assignments: [], fetchedAt: 0 };

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => auth,
}));

vi.mock("@/lib/study/agenda", () => ({
  useStudentAgenda: () => ({
    agenda: agendaState.agenda,
    academic: null,
    assignments: agendaState.assignments,
    loading: false,
    error: null,
    fetchedAt: agendaState.fetchedAt,
    data: { academic: null, planner: null, assignments: agendaState.assignments, agenda: agendaState.agenda },
    planner: null,
    refresh: () => {},
  }),
  buildAgenda: () => [],
  isPrepTarget: () => false,
}));

const getProgress = vi.fn();
vi.mock("@/lib/api", () => ({ getProgress: (...args: unknown[]) => getProgress(...args) }));

const asideApi = {
  getAchievements: vi.fn(),
  getDailyQuests: vi.fn(),
  getPresenceCount: vi.fn(),
  getRecentActivity: vi.fn(),
  getStudyStreak: vi.fn(),
  getStudySummary: vi.fn(),
  getWeeklyLeague: vi.fn(),
  presenceHeartbeat: vi.fn(),
};
vi.mock("@/lib/api/misc", () => ({
  getAchievements: (...a: unknown[]) => asideApi.getAchievements(...a),
  getDailyQuests: (...a: unknown[]) => asideApi.getDailyQuests(...a),
  getPresenceCount: (...a: unknown[]) => asideApi.getPresenceCount(...a),
  getRecentActivity: (...a: unknown[]) => asideApi.getRecentActivity(...a),
  getStudyStreak: (...a: unknown[]) => asideApi.getStudyStreak(...a),
  getStudySummary: (...a: unknown[]) => asideApi.getStudySummary(...a),
  getWeeklyLeague: (...a: unknown[]) => asideApi.getWeeklyLeague(...a),
  presenceHeartbeat: (...a: unknown[]) => asideApi.presenceHeartbeat(...a),
}));

const featuresApi = {
  getLeague: vi.fn(),
  srsSummary: vi.fn(),
  srsDue: vi.fn(),
};
vi.mock("@/lib/features-api", () => ({
  getLeague: (...a: unknown[]) => featuresApi.getLeague(...a),
  srsSummary: (...a: unknown[]) => featuresApi.srsSummary(...a),
  srsDue: (...a: unknown[]) => featuresApi.srsDue(...a),
}));

import { useStudyHub } from "@/components/study/useStudyHub";
import { resetStudyAsideCache } from "@/components/study/use-study-aside";

const ok = <T,>(data: T) => ({ ok: true as const, data, requestId: "test" });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

function useStatus() {
  return useStudyHub().session.status;
}

beforeEach(() => {
  vi.clearAllMocks();
  resetStudyAsideCache();
  auth = { user: null, loading: true };
  agendaState = { agenda: [], assignments: [], fetchedAt: 0 };

  getProgress.mockResolvedValue(ok({ overall_pct: 50 }));
  asideApi.presenceHeartbeat.mockResolvedValue(ok({}));
  asideApi.getPresenceCount.mockResolvedValue(ok({ count: 3, available: true }));
  asideApi.getStudyStreak.mockResolvedValue(ok({ current_streak: 2, longest_streak: 5, active_days: 9, weeks: 16, days: [], today: "2026-12-04" }));
  asideApi.getStudySummary.mockResolvedValue(ok({
    date: "2026-12-04",
    timezone: "UTC",
    streak: { current: 2, longest: 5, today_active: true, last_active: "2026-12-04" },
    goal: { target: 20, options: [10, 20, 40], answered: 8, correct: 6, counted: 8, remaining: 12, percent: 40, met: false },
    xp: { today: 72, week: 140, correct_today: 6, wrong_today: 2 },
  }));
  asideApi.getDailyQuests.mockResolvedValue(ok({ quests: [], done: 1, chest: null }));
  asideApi.getAchievements.mockResolvedValue(ok({ badges: [], earned: 0 }));
  asideApi.getWeeklyLeague.mockResolvedValue(ok({ available: false }));
  asideApi.getRecentActivity.mockResolvedValue(ok({ items: [], count: 0 }));
  featuresApi.getLeague.mockResolvedValue(ok({
    week_start: "2026-11-30",
    my: { points: 10, rank: 1, league: "Бронза", next_league: null, breakdown: {} },
    top: [],
    total: 1,
  }));
  featuresApi.srsSummary.mockResolvedValue(ok({ due: 2, learning: 0, total: 5, new_available: 1, subjects: [] }));
  featuresApi.srsDue.mockResolvedValue(ok({ items: [], count: 0 }));
});

describe("useStudyHub: единый гейт сессии", () => {
  it("пока сессия проверяется — ни одного защищённого запроса", async () => {
    auth = { user: null, loading: true };
    const { result } = renderHook(() => useStatus());

    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(result.current).toBe("loading");
    expect(getProgress).not.toHaveBeenCalled();
    expect(asideApi.getStudyStreak).not.toHaveBeenCalled();
    expect(featuresApi.getLeague).not.toHaveBeenCalled();
  });

  it("гостю без токена запросы не уходят", async () => {
    auth = { user: null, loading: false };
    const { result } = renderHook(() => useStatus());

    await waitFor(() => expect(result.current).toBe("guest"));
    expect(getProgress).not.toHaveBeenCalled();
    expect(asideApi.getStudyStreak).not.toHaveBeenCalled();
    expect(asideApi.presenceHeartbeat).not.toHaveBeenCalled();
  });

  it("после входа запросы уходят и данные заполняются", async () => {
    auth = { user: { id: "u1", groupId: "g1" }, loading: false };
    const { result } = renderHook(() => useStudyHub());

    await waitFor(() => expect(result.current.aside.streak.loading).toBe(false));

    expect(getProgress).toHaveBeenCalledTimes(1);
    expect(getProgress).toHaveBeenCalledWith(undefined, "g1");
    expect(result.current.aside.streak.data?.current_streak).toBe(2);
    expect(result.current.aside.presence.data?.count).toBe(3);
  });
});

describe("useStudyAside: одна волна вместо девяти блоков", () => {
  it("все источники стартуют сразу, медленная лига не блокирует остальные", async () => {
    auth = { user: { id: "u1", groupId: "g1" }, loading: false };
    const league = deferred<ReturnType<typeof ok>>();
    featuresApi.getLeague.mockReturnValue(league.promise);

    const { result } = renderHook(() => useStudyHub());

    await waitFor(() => expect(result.current.aside.streak.loading).toBe(false));

    // Все запросы уже запущены, хотя /league ещё висит.
    expect(featuresApi.getLeague).toHaveBeenCalledTimes(1);
    expect(asideApi.getStudyStreak).toHaveBeenCalledTimes(1);
    expect(asideApi.getDailyQuests).toHaveBeenCalledTimes(1);
    expect(asideApi.getAchievements).toHaveBeenCalledTimes(1);
    expect(asideApi.getRecentActivity).toHaveBeenCalledTimes(1);
    expect(featuresApi.srsSummary).toHaveBeenCalledTimes(1);
    expect(featuresApi.srsDue).toHaveBeenCalledTimes(1);
    expect(result.current.aside.league.loading).toBe(true);

    league.resolve(ok({
      week_start: "2026-11-30",
      my: { points: 10, rank: 1, league: "Бронза", next_league: null, breakdown: {} },
      top: [],
      total: 1,
    }));
    await waitFor(() => expect(result.current.aside.league.loading).toBe(false));
  });

  it("два смонтированных хаба не дублируют запросы правой колонки", async () => {
    auth = { user: { id: "u1" }, loading: false };
    renderHook(() => {
      useStudyHub();
      useStudyHub();
    });

    await waitFor(() => expect(asideApi.getStudyStreak).toHaveBeenCalled());
    expect(asideApi.getStudyStreak).toHaveBeenCalledTimes(1);
    expect(asideApi.presenceHeartbeat).toHaveBeenCalledTimes(1);
    expect(featuresApi.srsSummary).toHaveBeenCalledTimes(1);
  });
});

describe("useStudyHub: смена ДЗ/отработок инвалидирует план дня (У-213)", () => {
  it("первый снимок отработок — база, а не изменение: refreshToken не растёт", async () => {
    auth = { user: { id: "u1", groupId: "g1" }, loading: false };
    agendaState = { agenda: [], assignments: [], fetchedAt: 0 };
    const { result, rerender } = renderHook(() => useStudyHub());
    await waitFor(() => expect(result.current.ready).toBe(true));

    agendaState = { agenda: [], assignments: [{ id: "a1", status: "pending" }], fetchedAt: 1000 };
    rerender();
    await waitFor(() => expect(result.current.assignments.length).toBe(1));

    expect(result.current.refreshToken).toBe(0);
  });

  it("смена статуса отработки сдвигает refreshToken — TodayPlan перечитает план", async () => {
    auth = { user: { id: "u1", groupId: "g1" }, loading: false };
    agendaState = { agenda: [], assignments: [{ id: "a1", status: "pending" }], fetchedAt: 1000 };
    const { result, rerender } = renderHook(() => useStudyHub());
    await waitFor(() => expect(result.current.assignments.length).toBe(1));
    expect(result.current.refreshToken).toBe(0);

    agendaState = { agenda: [], assignments: [{ id: "a1", status: "passed" }], fetchedAt: 2000 };
    rerender();

    await waitFor(() => expect(result.current.refreshToken).toBe(1));
  });

  it("«Обновить» уже перечитал план: следующий снимок отработок токен не сдвигает", async () => {
    auth = { user: { id: "u1", groupId: "g1" }, loading: false };
    agendaState = { agenda: [], assignments: [{ id: "a1", status: "pending" }], fetchedAt: 1000 };
    const { result, rerender } = renderHook(() => useStudyHub());
    await waitFor(() => expect(result.current.assignments.length).toBe(1));

    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.refreshToken).toBe(1));

    agendaState = { agenda: [], assignments: [{ id: "a1", status: "passed" }], fetchedAt: 2000 };
    rerender();
    await waitFor(() => expect(result.current.assignments[0].status).toBe("passed"));

    expect(result.current.refreshToken).toBe(1);
  });
});
