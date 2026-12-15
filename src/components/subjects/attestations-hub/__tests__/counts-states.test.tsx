import { describe, expect, it } from "vitest";

/**
 * У-810: счётчик различает подтверждённый ноль, загрузку и сбой.
 * Сбой API не должен превращаться в ноль и прятать существующий вид работ.
 */
import { availableKinds } from "../config";
import { buildAttestationCounts } from "../useAttestationCounts";

const ok = (items: unknown[]) => ({ ok: true, data: { items } });
const fail = { ok: false, error: { code: "DB_UNAVAILABLE", message: "нет связи" } };

describe("счётчики аттестаций: три состояния", () => {
  it("сбой источника — undefined, а не ноль, и partial = true", () => {
    const { counts, partial } = buildAttestationCounts(
      { control: fail, credit: ok([]), exam: { ok: true, data: { total: 3 } }, banks: ok([]) },
      "physiology",
    );
    expect(counts.control).toBeUndefined();
    expect(counts.credit).toBe(0);
    expect(counts.exam).toBe(3);
    expect(partial).toBe(true);
  });

  it("подтверждённый ноль и частичный сбой различаются", () => {
    const zero = buildAttestationCounts(
      { control: ok([]), credit: ok([]), exam: { ok: true, data: { total: 0 } }, banks: ok([]) },
      "physiology",
    );
    expect(zero.partial).toBe(false);
    expect(zero.counts.control).toBe(0);
    expect(zero.counts.exam).toBe(0);
  });

  it("неизвестное (undefined) не прячет плашку, ноль — прячет", () => {
    expect(availableKinds(0, { control: undefined, credit: 0, exam: 2 })).toEqual(["control", "exam", "tickets"]);
    expect(availableKinds(0, { control: 0, credit: 0, exam: 0, tickets: 0 })).toEqual([]);
  });

  it("пока счётчиков нет вовсе — все типы на месте", () => {
    expect(availableKinds(0, null)).toContain("control");
  });
});
