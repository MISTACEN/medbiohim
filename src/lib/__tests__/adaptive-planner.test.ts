import { describe, expect, it } from "vitest";
import { planToday, type PlannerCard } from "@/lib/adaptive-planner";

/** У-777: адаптивный планировщик — бюджет, приоритет, причины по-русски. */

const TODAY = "2026-12-16";

describe("planToday", () => {
  it("пустой список карточек — пустой план", () => {
    expect(planToday({ cards: [], today: TODAY })).toEqual({ picks: [], minutes: 0, overdue: 0 });
  });

  it("лимит по бюджету: 20 минут по 40 секунд — не больше 30 карточек", () => {
    const cards: PlannerCard[] = Array.from({ length: 50 }, (_, index) => ({
      id: `c-${index + 1}`,
      dueAt: TODAY,
      lastReviewAt: TODAY,
    }));
    const plan = planToday({ cards, today: TODAY, budgetMinutes: 20, secondsPerCard: 40 });
    expect(plan.picks).toHaveLength(30);
    expect(plan.minutes).toBe(20);
  });

  it("маленький бюджет сокращает подборку и время", () => {
    const cards: PlannerCard[] = Array.from({ length: 10 }, (_, index) => ({ id: `c-${index + 1}` }));
    const plan = planToday({ cards, today: TODAY, budgetMinutes: 1, secondsPerCard: 40 });
    expect(plan.picks).toHaveLength(1);
    expect(plan.minutes).toBe(0.7);
  });

  it("порядок приоритета: просроченные → частые ошибки → давно не повторяли", () => {
    const cards: PlannerCard[] = [
      { id: "fresh", dueAt: "2026-12-20", lastReviewAt: "2026-12-15", lapses: 0 },
      { id: "old", dueAt: TODAY, lastReviewAt: "2026-11-01", lapses: 0 },
      { id: "mistake", dueAt: TODAY, lastReviewAt: "2026-12-15", lapses: 4 },
      { id: "overdue", dueAt: "2026-12-10", lastReviewAt: "2026-12-15", lapses: 0 },
    ];
    const plan = planToday({ cards, today: TODAY, budgetMinutes: 20, secondsPerCard: 40 });
    expect(plan.picks.map((pick) => pick.cardId)).toEqual(["overdue", "mistake", "old", "fresh"]);
    expect(plan.picks[0].reason).toBe("просрочено");
    expect(plan.picks[1].reason).toBe("ошибался 4 раза");
    expect(plan.picks[2].reason).toBe("давно не повторяли");
    expect(plan.overdue).toBe(1);
  });

  it("ошибки считаются и по history попыток, если поле lapses пустое", () => {
    const cards: PlannerCard[] = [
      { id: "a", dueAt: TODAY, lastReviewAt: TODAY },
      { id: "b", dueAt: TODAY, lastReviewAt: TODAY },
    ];
    const plan = planToday({
      cards,
      today: TODAY,
      reviews: [
        { cardId: "a", at: "2026-12-10", correct: false },
        { cardId: "a", at: "2026-12-11", correct: false },
        { cardId: "a", at: "2026-12-12", correct: false },
        { cardId: "b", at: "2026-12-12", correct: true },
      ],
    });
    expect(plan.picks[0]).toEqual({ cardId: "a", reason: "ошибался 3 раза" });
  });

  it("просроченные с ошибками называют и просрочку, и число ошибок", () => {
    const plan = planToday({
      cards: [{ id: "x", dueAt: "2026-12-14", lastReviewAt: "2026-12-10", lapses: 2 }],
      today: TODAY,
    });
    expect(plan.picks[0].reason).toBe("просрочено, ошибался 2 раза");
  });

  it("просрочка считается и при бюджете меньше числа просроченных", () => {
    const cards: PlannerCard[] = Array.from({ length: 5 }, (_, index) => ({
      id: `o-${index + 1}`,
      dueAt: "2026-12-10",
      lastReviewAt: "2026-12-15",
    }));
    const plan = planToday({ cards, today: TODAY, budgetMinutes: 1, secondsPerCard: 40 });
    expect(plan.picks).toHaveLength(1);
    expect(plan.overdue).toBe(5);
  });

  it("принимает Date как сегодня и не учитывает отменённые/битые даты как просрочку", () => {
    const plan = planToday({
      cards: [
        { id: "bad", dueAt: "не дата", lastReviewAt: "тоже нет" },
        { id: "today", dueAt: TODAY, lastReviewAt: "2026-12-15" },
      ],
      today: new Date("2026-12-16T09:00:00"),
    });
    expect(plan.overdue).toBe(0);
    expect(plan.picks).toHaveLength(2);
  });
});
