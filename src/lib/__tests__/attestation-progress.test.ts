import { describe, expect, it } from "vitest";

/**
 * У-812: закрытие программы и точность по тестам — разные числа.
 * Пройденные материалы не должны читаться как освоение.
 */
import { summarizeAttestationProgress } from "@/lib/attestation-progress";

const items = [
  { id: "t1", kind: "theory" },
  { id: "q1", kind: "test" },
  { id: "q2", kind: "test" },
  { id: "k1", kind: "task" },
];

describe("прогресс аттестации: два числа", () => {
  it("пусто — ноль пройдено, точность не определена", () => {
    const s = summarizeAttestationProgress(items, { read: [], correct: [], tasks: [] });
    expect(s.completionPct).toBe(0);
    expect(s.accuracyPct).toBe(0);
    expect(s.materialsComplete).toBe(false);
  });

  it("закрыто 2 из 4 — это 50 % программы, а не оценка", () => {
    const s = summarizeAttestationProgress(items, { read: ["t1"], correct: [], tasks: ["k1"] });
    expect(s.closed).toBe(2);
    expect(s.completionPct).toBe(50);
    expect(s.testsCorrect).toBe(0);
    expect(s.accuracyPct).toBe(0);
  });

  it("все материалы пройдены, но тесты не все верны: 100 % программы ≠ 100 % точности", () => {
    const s = summarizeAttestationProgress(items, { read: ["t1"], tasks: ["k1"], correct: ["q1"], checked: ["q1", "q2"] });
    expect(s.completionPct).toBe(100);
    expect(s.materialsComplete).toBe(true);
    expect(s.testsCorrect).toBe(1);
    expect(s.tests).toBe(2);
    expect(s.accuracyPct).toBe(50);
  });

  it("повторные и чужие id не удваивают закрытие", () => {
    const s = summarizeAttestationProgress(items, { read: ["t1", "t1", "чужой"], correct: [], tasks: [] });
    expect(s.closed).toBe(1);
    expect(s.completionPct).toBe(25);
  });

  it("нет тестов — точность null, а не ноль", () => {
    const s = summarizeAttestationProgress([{ id: "t1", kind: "theory" }], { read: ["t1"], correct: [], tasks: [] });
    expect(s.tests).toBe(0);
    expect(s.accuracyPct).toBeNull();
    expect(s.materialsComplete).toBe(true);
  });
});
