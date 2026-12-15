import { describe, expect, it } from "vitest";

/**
 * У-782: индекс готовности к зачёту.
 *
 * Правило, которое легко сделать неверным: не начатая тема уже снижает
 * покрытие, поэтому точность по ней не должна считаться второй раз. Плюс
 * границы: пустая программа, темы без повтора, высокая готовность без совета.
 */
import {
  CLOSE_THRESHOLD,
  READY_THRESHOLD,
  READINESS_WEIGHTS,
  clampPercent,
  computeReadiness,
  verdictLabel,
  verdictOf,
  weakestPart,
  type ReadinessTopic,
} from "../src/lib/readiness";

const topic = (percent: number, repeated = false, id = `t${percent}-${repeated}`): ReadinessTopic => ({ id, percent, repeated });

describe("У-782: индекс готовности", () => {
  it("пустая программа — нули, а не NaN", () => {
    const r = computeReadiness([]);
    expect(r).toMatchObject({ index: 0, coverage: 0, accuracy: 0, repetition: 0, topics: 0, started: 0, verdict: "not_ready" });
  });

  it("всё пройдено на 100 и повторено — 100 баллов", () => {
    const r = computeReadiness([topic(100, true, "a"), topic(100, true, "b")]);
    expect(r.index).toBe(100);
    expect(r.verdict).toBe("ready");
  });

  it("покрытие и повторение независимы: пройдено всё, но без повтора", () => {
    const r = computeReadiness([topic(100, false, "a"), topic(100, false, "b")]);
    // 0.45*1 + 0.35*1 + 0.2*0 = 80 → ровно порог
    expect(r.index).toBe(80);
    expect(r.repetition).toBe(0);
  });

  it("не начатая тема снижает покрытие, но не точность", () => {
    const r = computeReadiness([topic(90, true, "a"), topic(0, false, "b")]);
    expect(r.coverage).toBe(0.5);
    expect(r.accuracy).toBeCloseTo(0.9, 5); // делим на начатые, а не на все
    expect(r.started).toBe(1);
    expect(r.topics).toBe(2);
  });

  it("веса в сумме дают единицу — иначе индекс не 0…100", () => {
    const sum = READINESS_WEIGHTS.coverage + READINESS_WEIGHTS.accuracy + READINESS_WEIGHTS.repetition;
    expect(sum).toBeCloseTo(1, 10);
  });

  it("вердикт по порогам, нижняя граница включительно", () => {
    expect(verdictOf(READY_THRESHOLD)).toBe("ready");
    expect(verdictOf(READY_THRESHOLD - 1)).toBe("close");
    expect(verdictOf(CLOSE_THRESHOLD)).toBe("close");
    expect(verdictOf(CLOSE_THRESHOLD - 1)).toBe("not_ready");
    expect(verdictLabel("ready")).toBe("Готов к зачёту");
  });

  it("подсказка указывает на самую слабую часть и молчит при готовности", () => {
    const weakCoverage = computeReadiness([topic(95, true, "a"), topic(0, false, "b"), topic(0, false, "c")]);
    expect(weakestPart(weakCoverage)).toBe("coverage");
    const ready = computeReadiness([topic(100, true, "a"), topic(100, true, "b")]);
    expect(weakestPart(ready)).toBeNull();
  });

  it("percent вне диапазона и мусор приводятся к 0…100", () => {
    expect(clampPercent(-10)).toBe(0);
    expect(clampPercent(150)).toBe(100);
    expect(clampPercent("abc")).toBe(0);
    expect(clampPercent(null)).toBe(0);
    expect(clampPercent("72.4")).toBe(72);
  });

  it("индекс не выходит за 0…100 даже на странных данных", () => {
    const r = computeReadiness([topic(1000, true, "a"), topic(-5, true, "b")]);
    expect(r.index).toBeGreaterThanOrEqual(0);
    expect(r.index).toBeLessThanOrEqual(100);
  });
});
