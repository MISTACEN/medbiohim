import { describe, expect, it } from "vitest";

import {
  countBootRequests,
  OVERVIEW_REQUEST_THRESHOLD,
  OVERVIEW_TTI_BUDGET_MS,
  overviewTrigger,
} from "@/lib/study/overview-trigger";

/**
 * У-379: BFF `/study/overview` — только по триггерам.
 * Тест держит обе границы (TTI на 3G > цели и запросов > 10) и то, что
 * неизмеренный TTI сам по себе BFF не включает.
 */

describe("overviewTrigger", () => {
  it("TTI на 3G выше цели — BFF включается", () => {
    expect(overviewTrigger({ ttiMs: OVERVIEW_TTI_BUDGET_MS + 700, requestCount: 8 })).toEqual({
      use: true,
      reason: "tti_over_budget",
    });
  });

  it("ровно на цели TTI — ещё не включается", () => {
    expect(overviewTrigger({ ttiMs: OVERVIEW_TTI_BUDGET_MS, requestCount: 8 })).toEqual({
      use: false,
      reason: "within_budget",
    });
  });

  it("запросов больше 10 — BFF включается, даже если TTI в норме", () => {
    expect(
      overviewTrigger({ ttiMs: 1200, requestCount: OVERVIEW_REQUEST_THRESHOLD + 1 }),
    ).toEqual({ use: true, reason: "requests_over_threshold" });
  });

  it("ровно 10 запросов и быстрый TTI — остаёмся на отдельных эндпоинтах", () => {
    expect(
      overviewTrigger({ ttiMs: 1200, requestCount: OVERVIEW_REQUEST_THRESHOLD }),
    ).toEqual({ use: false, reason: "within_budget" });
  });

  it("TTI не мерили (null) при 8 запросах — BFF не включается", () => {
    expect(overviewTrigger({ ttiMs: null, requestCount: 8 })).toEqual({
      use: false,
      reason: "within_budget",
    });
    expect(overviewTrigger({ requestCount: 8 })).toEqual({
      use: false,
      reason: "within_budget",
    });
  });

  it("запросы важнее TTI: причина называет счётчик", () => {
    expect(overviewTrigger({ ttiMs: 9000, requestCount: 27 })).toEqual({
      use: true,
      reason: "requests_over_threshold",
    });
  });

  it("нулевые и мусорные входы не включают BFF", () => {
    expect(overviewTrigger({ ttiMs: Number.NaN, requestCount: 0 }).use).toBe(false);
    expect(overviewTrigger({ ttiMs: Infinity, requestCount: Number.NaN }).use).toBe(false);
  });
});

describe("countBootRequests", () => {
  it("считает уникальные пары метод+путь /api/v1 и не считает статику", () => {
    const samples = [
      { url: "https://medbiohim.vercel.app/api/v1/academic/state" },
      { url: "/api/v1/academic/state" }, // тот же запрос вторым вызовом
      { url: "/api/v1/progress?scope=1" },
      { url: "/api/v1/progress?scope=2" }, // query не отличает запрос
      { url: "https://medbiohim.vercel.app/_next/static/chunk.js" },
      { url: "/api/v1/srs/due", method: "post" },
      { url: "/api/v1/srs/due", method: "GET" },
    ];
    expect(countBootRequests(samples)).toBe(4);
  });

  it("preflight и HEAD не считаются, /api/v10 — не наш префикс", () => {
    const samples = [
      { url: "/api/v1/me", method: "OPTIONS" },
      { url: "/api/v1/me", method: "HEAD" },
      { url: "/api/v10/other" },
      { url: "" },
    ];
    expect(countBootRequests(samples)).toBe(0);
  });

  it("префикс без завершающего слеша распознаётся, хвостовой слеш схлопывается", () => {
    const samples = [
      { url: "/api/v1" },
      { url: "/api/v1/" },
      { url: "/api/v1/study/overview/" },
    ];
    expect(countBootRequests(samples)).toBe(2);
  });
});
