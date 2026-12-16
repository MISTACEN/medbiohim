import { describe, expect, it } from "vitest";

import {
  APPLY_STREAK,
  FREE_MIN_CORRECT,
  MASTERY_LEVEL_LABELS,
  RECALL_STREAK,
  levelFromStats,
  type MasteryStats,
} from "@/lib/mastery-levels";

/**
 * У-800: переход по прозрачному критерию — recognize → recall после ≥3 верных
 * подряд, recall → free после ≥5 верных и ≥1 ошибки, free → apply после ≥7
 * верных подряд.
 */
const base: MasteryStats = { attempts: 0, correct: 0, streak: 0 };

describe("levelFromStats: recognize → recall", () => {
  it(`менее ${RECALL_STREAK} верных подряд — остаёмся в узнавании`, () => {
    const result = levelFromStats({ ...base, attempts: 2, correct: 2, streak: 2 });
    expect(result.level).toBe("recognize");
    expect(result.ready).toBe(false);
    expect(result.reason).toContain("ещё 1");
  });

  it(`${RECALL_STREAK} верных подряд — ready с человеческой причиной`, () => {
    const result = levelFromStats({ ...base, attempts: 3, correct: 3, streak: 3 });
    expect(result.level).toBe("recall");
    expect(result.ready).toBe(true);
    expect(result.reason).toBe("3 верных подряд — можно без вариантов");
  });
});

describe("levelFromStats: recall → free", () => {
  it(`${FREE_MIN_CORRECT} верных без единой ошибки — переход преждевременен`, () => {
    const result = levelFromStats({ ...base, attempts: 5, correct: 5, streak: 5, lastLevel: "recall" });
    expect(result.level).toBe("recall");
    expect(result.ready).toBe(false);
    expect(result.reason).toContain("ошибка");
  });

  it(`${FREE_MIN_CORRECT} верных и была ошибка — free`, () => {
    const result = levelFromStats({ ...base, attempts: 6, correct: 5, streak: 5, lastLevel: "recall" });
    expect(result.level).toBe("free");
    expect(result.ready).toBe(true);
    expect(result.reason).toContain("свободный ответ");
  });
});

describe("levelFromStats: free → apply", () => {
  it(`${APPLY_STREAK} верных подряд — применение`, () => {
    const result = levelFromStats({ ...base, attempts: 10, correct: 9, streak: 7, lastLevel: "free" });
    expect(result.level).toBe("apply");
    expect(result.next).toBeNull();
    expect(result.reason).toBe("7 верных подряд — можно применять");
  });

  it("серия прервана — остаёмся в free, но не понижаем уровень", () => {
    const result = levelFromStats({ ...base, attempts: 10, correct: 9, streak: 2, lastLevel: "free" });
    expect(result.level).toBe("free");
    expect(result.ready).toBe(false);
  });
});

describe("levelFromStats: границы", () => {
  it("нет данных — recognize, причина называет порог", () => {
    const result = levelFromStats(base);
    expect(result.level).toBe("recognize");
    expect(result.next).toBe("recall");
    expect(result.reason).toContain(`ещё ${RECALL_STREAK}`);
  });

  it("apply — высший уровень, next null", () => {
    const result = levelFromStats({ attempts: 20, correct: 20, streak: 12, lastLevel: "apply" });
    expect(result.level).toBe("apply");
    expect(result.next).toBeNull();
  });

  it("отрицательная серия не уводит ниже recognize", () => {
    const result = levelFromStats({ attempts: 3, correct: 0, streak: -2 });
    expect(result.level).toBe("recognize");
  });
});

describe("метки уровней", () => {
  it("все четыре уровня подписаны по-русски", () => {
    expect(MASTERY_LEVEL_LABELS.recognize).toBe("узнавание");
    expect(MASTERY_LEVEL_LABELS.recall).toBe("воспроизведение");
    expect(MASTERY_LEVEL_LABELS.free).toBe("свободный ответ");
    expect(MASTERY_LEVEL_LABELS.apply).toBe("применение");
  });
});
