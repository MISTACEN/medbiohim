import { describe, expect, it } from "vitest";
import { buildExamPlan, EXAM_MAX_PER_DAY } from "../src/routes/srs/08-exam-plan";

/** У-799: Exam Scheduler — очередь SRS подтягивается к дате экзамена. */
const NOW = Date.parse("2026-12-16T00:00:00.000Z");
const EXAM = "2026-12-26"; // +10 дней
const after = (iso: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: "c-" + i, due_at: new Date(Date.parse(iso) + i * 3600_000).toISOString() }));

describe("buildExamPlan", () => {
  it("переносит только карточки, назначенные после экзамена", () => {
    const cards = [
      { id: "before", due_at: "2026-12-18T00:00:00.000Z" },
      ...after("2027-01-10T00:00:00.000Z", 3),
    ];
    const plan = buildExamPlan(cards, EXAM, NOW);
    expect(plan.to_move).toBe(3);
    expect(plan.changes.map((c: { id: string }) => c.id)).not.toContain("before");
    for (const change of plan.changes as Array<{ due_at: string }>) {
      expect(Date.parse(change.due_at)).toBeLessThan(Date.parse(EXAM + "T23:59:59.000Z"));
    }
  });

  it("раскидывает по дням и не превышает per_day", () => {
    const plan = buildExamPlan(after("2027-01-10T00:00:00.000Z", 60), EXAM, NOW);
    expect(plan.days).toBe(11); // 10 суток + остаток дня экзамена
    expect(plan.per_day).toBe(6);
    const perDue = new Map<string, number>();
    for (const change of plan.changes as Array<{ due_at: string }>) {
      perDue.set(change.due_at, (perDue.get(change.due_at) || 0) + 1);
    }
    expect(Math.max(...perDue.values())).toBe(6);
    expect(plan.changes.length).toBe(60);
  });

  it("дневной лимит ограничен EXAM_MAX_PER_DAY, хвост встаёт до экзамена", () => {
    const plan = buildExamPlan(after("2027-02-01T00:00:00.000Z", 400), EXAM, NOW);
    expect(plan.per_day).toBeLessThanOrEqual(EXAM_MAX_PER_DAY);
    expect(plan.per_day).toBe(EXAM_MAX_PER_DAY);
    const examEnd = Date.parse(EXAM + "T23:59:59.000Z");
    for (const change of plan.changes as Array<{ due_at: string }>) {
      expect(Date.parse(change.due_at)).toBeLessThan(examEnd);
    }
  });

  it("если всё уже до экзамена — переносить нечего", () => {
    const plan = buildExamPlan([{ id: "a", due_at: "2026-12-17T00:00:00.000Z" }], EXAM, NOW);
    expect(plan.to_move).toBe(0);
    expect(plan.changes).toEqual([]);
  });
});
