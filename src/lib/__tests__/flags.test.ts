import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-768: feature flags — доля rollout по хэшу userId и кэш 60 с в памяти.
 * Сеть подменена: проверяется сам контракт `isFlagEnabled`, а не транспорт.
 */
const apiMock = vi.hoisted(() => vi.fn());

vi.mock("../api", () => ({ api: apiMock }));

import {
  FLAGS_CACHE_TTL_MS,
  clearFlagsCache,
  fnv1a,
  getFlags,
  isFlagEnabled,
  isFlagInRollout,
  userBucket,
} from "../flags";

function flagsResponse(items: Array<Record<string, unknown>>) {
  return { ok: true, data: { items }, requestId: "req-1" };
}

const FLAGS = [
  { key: "always_off", enabled: true, rollout_pct: 0, description: null },
  { key: "always_on", enabled: true, rollout_pct: 100, description: null },
  { key: "half", enabled: true, rollout_pct: 50, description: "половина" },
  { key: "disabled", enabled: false, rollout_pct: 100, description: null },
];

beforeEach(() => {
  apiMock.mockReset();
  clearFlagsCache();
});

afterEach(() => {
  vi.useRealTimers();
  clearFlagsCache();
});

describe("fnv1a / userBucket", () => {
  it("fnv1a совпадает с эталонными векторами FNV-1a 32-bit", () => {
    expect(fnv1a("")).toBe(0x811c9dc5);
    expect(fnv1a("a")).toBe(0xe40c292c);
    expect(fnv1a("foobar")).toBe(0xbf9cf968);
  });

  it("бакет всегда в диапазоне 0..99 и стабилен для одного userId", () => {
    for (const id of ["user-1", "student-42", "00000000-0000-4000-8000-000000000000", "кириллица"]) {
      const bucket = userBucket(id);
      expect(Number.isInteger(bucket)).toBe(true);
      expect(bucket).toBeGreaterThanOrEqual(0);
      expect(bucket).toBeLessThan(100);
      expect(userBucket(id)).toBe(bucket);
    }
  });
});

describe("isFlagInRollout", () => {
  it("0% — выключено для любого пользователя", () => {
    const flag = { enabled: true, rollout_pct: 0 };
    for (let i = 0; i < 50; i += 1) expect(isFlagInRollout(flag, `user-${i}`)).toBe(false);
  });

  it("100% — включено для всех, даже без userId", () => {
    const flag = { enabled: true, rollout_pct: 100 };
    expect(isFlagInRollout(flag, "user-1")).toBe(true);
    expect(isFlagInRollout(flag, null)).toBe(true);
    expect(isFlagInRollout(flag, undefined)).toBe(true);
  });

  it("50% — детерминированно по userId, примерно половина пользователей", () => {
    const flag = { enabled: true, rollout_pct: 50 };
    let enabled = 0;
    for (let i = 0; i < 1000; i += 1) {
      const id = `student-${i}`;
      const first = isFlagInRollout(flag, id);
      expect(isFlagInRollout(flag, id)).toBe(first);
      expect(first).toBe(userBucket(id) < 50);
      if (first) enabled += 1;
    }
    expect(enabled).toBeGreaterThan(400);
    expect(enabled).toBeLessThan(600);
  });

  it("выключенный флаг — false даже при 100%", () => {
    expect(isFlagInRollout({ enabled: false, rollout_pct: 100 }, "user-1")).toBe(false);
  });

  it("без userId персональную долю не разыгрываем", () => {
    expect(isFlagInRollout({ enabled: true, rollout_pct: 50 }, null)).toBe(false);
    expect(isFlagInRollout({ enabled: true, rollout_pct: 50 }, "")).toBe(false);
  });

  it("битый rollout_pct — false, а не исключение", () => {
    expect(isFlagInRollout({ enabled: true, rollout_pct: Number.NaN }, "user-1")).toBe(false);
    expect(isFlagInRollout(null, "user-1")).toBe(false);
  });
});

describe("isFlagEnabled", () => {
  it("0% / 100% / 50% на данных из API", async () => {
    apiMock.mockResolvedValue(flagsResponse(FLAGS));

    expect(await isFlagEnabled("always_off", "user-1")).toBe(false);
    expect(await isFlagEnabled("always_on", "user-1")).toBe(true);
    expect(await isFlagEnabled("disabled", "user-1")).toBe(false);

    const low = Array.from({ length: 1000 }, (_, i) => `student-${i}`)
      .filter((id) => userBucket(id) < 50)
      .slice(0, 5);
    const high = Array.from({ length: 1000 }, (_, i) => `student-${i}`)
      .filter((id) => userBucket(id) >= 50)
      .slice(0, 5);
    expect(low.length).toBeGreaterThan(0);
    expect(high.length).toBeGreaterThan(0);
    for (const id of low) expect(await isFlagEnabled("half", id)).toBe(true);
    for (const id of high) expect(await isFlagEnabled("half", id)).toBe(false);
  });

  it("неизвестный ключ — false", async () => {
    apiMock.mockResolvedValue(flagsResponse(FLAGS));
    expect(await isFlagEnabled("no_such_flag", "user-1")).toBe(false);
    expect(await isFlagEnabled("", "user-1")).toBe(false);
  });

  it("кэш 60 с: повторные вызовы не ходят в сеть, после TTL — обновляют", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-19T12:00:00Z"));
    apiMock.mockResolvedValue(flagsResponse([{ key: "new_ui", enabled: true, rollout_pct: 100 }]));

    expect(await isFlagEnabled("new_ui", "user-1")).toBe(true);
    expect(await isFlagEnabled("new_ui", "user-2")).toBe(true);
    expect(await getFlags()).toHaveLength(1);
    expect(apiMock).toHaveBeenCalledTimes(1);
    expect(apiMock).toHaveBeenCalledWith("/flags");

    vi.advanceTimersByTime(FLAGS_CACHE_TTL_MS - 1);
    expect(await isFlagEnabled("new_ui", "user-1")).toBe(true);
    expect(apiMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(2);
    expect(await isFlagEnabled("new_ui", "user-1")).toBe(true);
    expect(apiMock).toHaveBeenCalledTimes(2);
  });

  it("сбой API — false и без кэширования ошибки: следующий вызов пробует снова", async () => {
    apiMock.mockResolvedValueOnce({ ok: false, error: { code: "DB_UNAVAILABLE", message: "нет" }, requestId: "r" });
    expect(await isFlagEnabled("always_on", "user-1")).toBe(false);
    expect(apiMock).toHaveBeenCalledTimes(1);

    apiMock.mockResolvedValueOnce(flagsResponse(FLAGS));
    expect(await isFlagEnabled("always_on", "user-1")).toBe(true);
    expect(apiMock).toHaveBeenCalledTimes(2);
  });

  it("исключение транспорта не вылетает наружу", async () => {
    apiMock.mockRejectedValueOnce(new Error("network down"));
    expect(await isFlagEnabled("always_on", "user-1")).toBe(false);
  });
});
