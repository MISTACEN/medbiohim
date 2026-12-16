import { describe, expect, it } from "vitest";

import { assessMastery, MIN_ANSWERS, MIN_QUESTIONS, STALE_DAYS } from "@/lib/mastery-confidence";

/**
 * У-806: надёжность оценки освоения. 100% на двух вопросах — не доказательство:
 * функция должна понижать уверенность при малой выборке, старых данных и
 * честно объяснять почему.
 */
const NOW = "2026-12-16T10:00:00.000Z";
const daysAgo = (n: number) => new Date(Date.parse(NOW) - n * 86_400_000).toISOString();

describe("assessMastery: пороги надёжности", () => {
  it("меньше MIN_ANSWERS попыток — low, reliable false, note про мало данных", () => {
    const result = assessMastery({ attempts: MIN_ANSWERS - 1, correct: 4, lastAt: daysAgo(1), now: NOW, totalQuestions: 10 });
    expect(result.level).toBe("low");
    expect(result.reliable).toBe(false);
    expect(result.note).toContain("Мало данных: 4 попытки");
  });

  it("ровно MIN_ANSWERS попыток — уже не low по выборке", () => {
    const result = assessMastery({ attempts: MIN_ANSWERS, correct: 4, lastAt: daysAgo(1), now: NOW, totalQuestions: 10 });
    expect(result.level).not.toBe("low");
    expect(result.reliable).toBe(true);
  });

  it("меньше MIN_QUESTIONS разных вопросов — low, даже если попыток хватает", () => {
    const result = assessMastery({ attempts: 10, correct: 10, lastAt: daysAgo(1), now: NOW, totalQuestions: MIN_QUESTIONS - 1 });
    expect(result.level).toBe("low");
    expect(result.reliable).toBe(false);
    expect(result.note).toContain("Мало вопросов: 2");
  });

  it("пустая история: попыток нет — low с честной формулировкой", () => {
    const result = assessMastery({ attempts: 0, correct: 0, lastAt: null, now: NOW, totalQuestions: 20 });
    expect(result.level).toBe("low");
    expect(result.reliable).toBe(false);
    expect(result.note).toBe("Мало данных: попыток нет");
    expect(result.freshDays).toBeNull();
  });
});

describe("assessMastery: свежесть", () => {
  it(`попытка старше ${STALE_DAYS} дней — low с пометкой об устаревании`, () => {
    const result = assessMastery({ attempts: 12, correct: 11, lastAt: daysAgo(STALE_DAYS + 1), now: NOW, totalQuestions: 10 });
    expect(result.level).toBe("low");
    expect(result.reliable).toBe(false);
    expect(result.note).toContain("Данные устарели");
    expect(result.freshDays).toBe(STALE_DAYS + 1);
  });

  it("свежая попытка внутри порога — свежесть не понижает уровень", () => {
    const result = assessMastery({ attempts: 12, correct: 11, lastAt: daysAgo(STALE_DAYS), now: NOW, totalQuestions: 10 });
    expect(result.level).toBe("high");
    expect(result.reliable).toBe(true);
  });

  it("freshDays считается по дате последней попытки", () => {
    const result = assessMastery({ attempts: 6, correct: 5, lastAt: daysAgo(3), now: NOW, totalQuestions: 10 });
    expect(result.freshDays).toBe(3);
  });
});

describe("assessMastery: уровни уверенности", () => {
  it("много свежих данных — high", () => {
    const result = assessMastery({ attempts: 12, correct: 11, lastAt: daysAgo(1), now: NOW, totalQuestions: 15 });
    expect(result.level).toBe("high");
    expect(result.reliable).toBe(true);
  });

  it("средняя выборка — medium", () => {
    const result = assessMastery({ attempts: 6, correct: 5, lastAt: daysAgo(2), now: NOW, totalQuestions: 8 });
    expect(result.level).toBe("medium");
    expect(result.reliable).toBe(true);
    expect(result.note).toContain("Данных достаточно: 6 попыток");
  });

  it("выборка/вопросы считаются и попадают в результат", () => {
    const result = assessMastery({ attempts: 7, correct: 6, lastAt: daysAgo(2), now: NOW, totalQuestions: 9 });
    expect(result.sample).toBe(7);
    expect(result.questions).toBe(9);
  });

  it("мусор на входе не ломает функцию (NaN/строки)", () => {
    const result = assessMastery({ attempts: Number.NaN, correct: null, lastAt: "мусор", now: "тоже", totalQuestions: undefined });
    expect(result.level).toBe("low");
    expect(result.reliable).toBe(false);
    expect(result.sample).toBe(0);
    expect(result.freshDays).toBeNull();
  });
});
