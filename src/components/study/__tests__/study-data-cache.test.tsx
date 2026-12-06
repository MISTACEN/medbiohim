import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Ф6-01: у /study один источник учебных данных.
 *
 * Проверки держат три обещания `study-data.ts`:
 *  1. повторный вызов не стреляет в сеть, пока снимок свежий (TTL);
 *  2. одновременные вызовы склеиваются в один запрос;
 *  3. ошибка не кэшируется — «Повторить» действительно повторяет.
 */

const api = vi.hoisted(() => ({
  getAcademicState: vi.fn(),
  getStudentPlanner: vi.fn(),
  listMyAssignments: vi.fn(),
  getProgress: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ getProgress: (...args: unknown[]) => api.getProgress(...args) }));
vi.mock("@/lib/api/misc", () => ({ getAcademicState: (...args: unknown[]) => api.getAcademicState(...args) }));
vi.mock("@/lib/api/schedule", () => ({ getStudentPlanner: (...args: unknown[]) => api.getStudentPlanner(...args) }));
vi.mock("@/lib/api/homeworks", () => ({ listMyAssignments: (...args: unknown[]) => api.listMyAssignments(...args) }));

import {
  STUDY_DATA_TTL_MS,
  loadStudySource,
  resetStudyDataCache,
  studyDataFetchedAt,
  useStudySources,
} from "@/lib/study/study-data";
import { useStudentAgenda } from "@/lib/study/agenda";

const ok = <T,>(data: T) => ({ ok: true as const, data, requestId: "test" });
const fail = { ok: false as const, error: { message: "500" }, requestId: "test" };

beforeEach(() => {
  vi.clearAllMocks();
  resetStudyDataCache();
  api.getAcademicState.mockResolvedValue(ok({ debts: [], upcoming: [], weak_topics: [], recommendations: [], session: null, plan: null, metrics: null }));
  api.getStudentPlanner.mockResolvedValue(ok({ homeworks: [] }));
  api.listMyAssignments.mockResolvedValue(ok({ items: [] }));
  api.getProgress.mockResolvedValue(ok({ overall_pct: 42 }));
});

describe("study-data: кэш и склейка запросов", () => {
  it("свежий снимок отдаётся из кэша без нового запроса", async () => {
    const factory = vi.fn().mockResolvedValue(ok({ value: 1 }));

    const first = await loadStudySource("study:test:cached", factory);
    const second = await loadStudySource("study:test:cached", factory);

    expect(factory).toHaveBeenCalledTimes(1);
    expect(first.fromCache).toBe(false);
    expect(second.fromCache).toBe(true);
    expect(studyDataFetchedAt("study:test:cached")).toBe(first.fetchedAt);
  });

  it("после TTL снимок перечитывается", async () => {
    const factory = vi.fn().mockResolvedValue(ok({ value: 1 }));
    vi.useFakeTimers();
    try {
      await loadStudySource("study:test:ttl", factory, STUDY_DATA_TTL_MS);
      vi.setSystemTime(Date.now() + STUDY_DATA_TTL_MS + 1);
      await loadStudySource("study:test:ttl", factory, STUDY_DATA_TTL_MS);
    } finally {
      vi.useRealTimers();
    }

    expect(factory).toHaveBeenCalledTimes(2);
  });

  it("одновременные вызовы дают один сетевой запрос", async () => {
    const factory = vi.fn().mockResolvedValue(ok({ value: 1 }));

    const [a, b] = await Promise.all([
      loadStudySource("study:test:inflight", factory),
      loadStudySource("study:test:inflight", factory),
    ]);

    expect(factory).toHaveBeenCalledTimes(1);
    expect(a.fetchedAt).toBe(b.fetchedAt);
  });

  it("ошибку не кэширует: повторный вызов снова идёт в сеть", async () => {
    const factory = vi.fn().mockResolvedValueOnce(fail).mockResolvedValueOnce(ok({ value: 2 }));

    const first = await loadStudySource("study:test:error", factory as never);
    const second = await loadStudySource("study:test:error", factory as never);

    expect(factory).toHaveBeenCalledTimes(2);
    expect(first.result.ok).toBe(false);
    expect(second.result.ok).toBe(true);
  });
});

describe("useStudySources: один снимок на всех потребителей", () => {
  it("два хука не дублируют academic/planner/assignments", async () => {
    const { result } = renderHook(() => {
      const first = useStudySources();
      const second = useStudySources();
      return { first, second };
    });

    await waitFor(() => expect(result.current.first.loading).toBe(false));
    await waitFor(() => expect(result.current.second.loading).toBe(false));

    expect(api.getAcademicState).toHaveBeenCalledTimes(1);
    expect(api.getStudentPlanner).toHaveBeenCalledTimes(1);
    expect(api.listMyAssignments).toHaveBeenCalledTimes(1);
    expect(result.current.second.assignments).toEqual([]);
  });

  it("refresh сбрасывает кэш и делает ровно один новый запрос на источник", async () => {
    const { result } = renderHook(() => useStudySources());

    await waitFor(() => expect(result.current.loading).toBe(false));
    result.current.refresh();

    await waitFor(() => expect(api.getAcademicState).toHaveBeenCalledTimes(2));
    expect(api.getStudentPlanner).toHaveBeenCalledTimes(2);
    expect(api.listMyAssignments).toHaveBeenCalledTimes(2);
  });

  it("пока сессия не готова (enabled=false) запросы не уходят", async () => {
    const { result } = renderHook(() => useStudySources({ enabled: false }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(api.getAcademicState).not.toHaveBeenCalled();
    expect(api.getStudentPlanner).not.toHaveBeenCalled();
    expect(api.listMyAssignments).not.toHaveBeenCalled();
  });

  it("хаб (/study) и секция на той же странице — по одному запросу на источник", async () => {
    const { result } = renderHook(() => {
      useStudentAgenda();
      return useStudySources();
    });

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(api.getAcademicState).toHaveBeenCalledTimes(1);
    expect(api.getStudentPlanner).toHaveBeenCalledTimes(1);
    expect(api.listMyAssignments).toHaveBeenCalledTimes(1);
  });
});
