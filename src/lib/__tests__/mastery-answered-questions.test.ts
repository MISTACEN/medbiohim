import { describe, expect, it } from "vitest";

import { assessMastery } from "@/lib/mastery-confidence";

/**
 * Пак 5, стр. 58: надёжность оценки освоения считается по РАЗНЫМ вопросам.
 * Один вопрос, отвеченный восемь раз, — не выборка из восьми вопросов.
 */
const NOW = "2026-12-16T10:00:00.000Z";
const LAST = "2026-12-15T10:00:00.000Z";

describe("assessMastery: разные вопросы против размера снимка", () => {
  it("восемь ответов на один вопрос из десяти — «мало вопросов», низкая надёжность", () => {
    const result = assessMastery({
      attempts: 8,
      correct: 8,
      lastAt: LAST,
      now: NOW,
      totalQuestions: 10,
      questionsTouched: 1,
    });
    expect(result.reliable).toBe(false);
    expect(result.level).toBe("low");
    expect(result.note).toContain("Мало вопросов: 1 вопрос");
    expect(result.questions).toBe(1);
  });

  it("без questionsTouched порог по-прежнему считается по размеру снимка", () => {
    const result = assessMastery({ attempts: 8, correct: 8, lastAt: LAST, now: NOW, totalQuestions: 10 });
    expect(result.reliable).toBe(true);
    expect(result.level).toBe("medium");
    expect(result.questions).toBe(10);
  });

  it("три разных вопроса снимка из десяти — порог пройден", () => {
    const result = assessMastery({
      attempts: 6,
      correct: 5,
      lastAt: LAST,
      now: NOW,
      totalQuestions: 10,
      questionsTouched: 3,
    });
    expect(result.reliable).toBe(true);
    expect(result.note).toContain("Данных достаточно");
  });
});
