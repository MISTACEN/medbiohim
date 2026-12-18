import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Ф6-02: план дня кэшируется, показывает время сборки и обновляется вручную.
 *
 * Здесь проверяется поведение, которое иначе тихо откатится: второй рендер
 * TodayPlan в пределах TTL не идёт в сеть, «обновить» идёт всегда, а бейдж
 * устаревания — арифметика TTL, а не догадка.
 */

const getProgressMastery = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ getProgressMastery: (...args: unknown[]) => getProgressMastery(...args) }));

import { TodayPlan, resetTodayPlanCache } from "@/components/study/TodayPlan";
import { PLAN_TTL_MS, createTtlCache, fmtBuildTime, isStale, planFingerprint } from "@/lib/study/plan-cache";

const ok = (data: unknown) => ({ ok: true as const, data, requestId: "test" });

const mastery = (since: string) => ({
  source_kind: "full_test",
  since,
  subject: { slug: "histology", name: "Гистология" },
  source_test: { id: "t-1", title: "Полный тест", percent: 70 },
  topics: [],
  queue: [{ question_id: "q-1", prompt: "Тромбоциты", wrong: 3, streak: 0 }],
});

beforeEach(() => {
  vi.clearAllMocks();
  resetTodayPlanCache();
  getProgressMastery.mockResolvedValue(ok(mastery("2026-12-04T10:00:00.000Z")));
});

describe("plan-cache: арифметика TTL", () => {
  it("свежая запись отдаётся, просроченная — только через peek", () => {
    const cache = createTtlCache<number>(60_000);
    const at = 1_000_000;
    cache.set("k", 1, at);

    expect(cache.get("k", at + 30_000)?.data).toBe(1);
    expect(cache.get("k", at + 61_000)).toBeNull();
    expect(cache.peek("k")?.data).toBe(1);
  });

  it("isStale: без времени сборки данные считаются устаревшими", () => {
    expect(isStale(0)).toBe(true);
    expect(isStale(null)).toBe(true);
    expect(isStale(1_000, 1_000 + PLAN_TTL_MS - 1)).toBe(false);
    expect(isStale(1_000, 1_000 + PLAN_TTL_MS + 1)).toBe(true);
  });

  it("время сборки печатается как ЧЧ:ММ, без времени — прочерк", () => {
    expect(fmtBuildTime(0)).toBe("—");
    const at = new Date(2026, 11, 7, 9, 5).getTime();
    expect(fmtBuildTime(at)).toBe("09:05");
  });

  it("отпечаток снимка меняется вместе с generated_at/since", () => {
    expect(planFingerprint({ generated_at: "a", since: "b" })).not.toBe(planFingerprint({ generated_at: "a", since: "c" }));
    expect(planFingerprint(null)).toBe("");
  });
});

describe("TodayPlan: кэш, время сборки и ручное обновление", () => {
  it("показывает время сборки и не пересчитывает план при повторном монтировании", async () => {
    const first = render(<TodayPlan />);
    await waitFor(() => expect(screen.getByTestId("today-plan-built")).toBeInTheDocument());
    expect(getProgressMastery).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("today-plan-built").textContent).toMatch(/собрано в \d{2}:\d{2}/);
    first.unmount();

    render(<TodayPlan />);
    await waitFor(() => expect(screen.getByTestId("today-plan-built")).toBeInTheDocument());
    // Снимок свежий — второго запроса нет.
    expect(getProgressMastery).toHaveBeenCalledTimes(1);
  });

  it("«обновить» перечитывает план и помечает изменившиеся данные", async () => {
    render(<TodayPlan />);
    await waitFor(() => expect(screen.getByTestId("today-plan-refresh")).toBeInTheDocument());

    getProgressMastery.mockResolvedValue(ok(mastery("2026-12-05T08:00:00.000Z")));
    fireEvent.click(screen.getByTestId("today-plan-refresh"));

    await waitFor(() => expect(getProgressMastery).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByTestId("today-plan-changed")).toBeInTheDocument());
    expect(screen.getByTestId("today-plan-changed")).toHaveTextContent("данные изменились");
  });

  it("кэш привязан к дате: снимок, собранный вчера, сегодня не подхватывается", async () => {
    // Только Date: waitFor и таймеры остаются настоящими.
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(2026, 11, 10, 23, 59, 40));
      const first = render(<TodayPlan />);
      await waitFor(() => expect(screen.getByTestId("today-plan-built")).toBeInTheDocument());
      expect(getProgressMastery).toHaveBeenCalledTimes(1);
      first.unmount();

      // 00:00:10 — с прошлой сборки прошло полминуты (TTL не истёк), но наступил другой день.
      vi.setSystemTime(new Date(2026, 11, 11, 0, 0, 10));
      const second = render(<TodayPlan />);
      await waitFor(() => expect(getProgressMastery).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.getByTestId("today-plan-built")).toBeInTheDocument());
      second.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});
