import { describe, expect, it } from "vitest";

import { overallPercent } from "@/components/physiology/progress-overall";

/**
 * B-110: «Общий: —» на вкладке «Прогресс». Worker /api/v1/progress не отдаёт
 * overall_pct, поэтому процент считается из items (строка предмета) и, если её
 * нет, из сводки плана (passed / total).
 */
describe("overallPercent", () => {
  it("берёт percent строки текущего предмета", () => {
    const progress = { items: [{ subject_id: "s-1", percent: 42.4 }, { subject_id: "s-2", percent: 90 }] };
    expect(overallPercent(progress, "s-1")).toBe(42);
  });

  it("не путает предметы: строка другого предмета не подставляется", () => {
    const progress = { items: [{ subject_id: "s-2", percent: 90 }] };
    expect(overallPercent(progress, "s-1", { total: 8, passed: 3 })).toBe(38);
  });

  it("без строки прогресса считает долю освоенных тем плана", () => {
    const progress = { items: [] };
    expect(overallPercent(progress, "s-1", { total: 8, passed: 8 })).toBe(100);
    expect(overallPercent(progress, "s-1", { total: 8, passed: 0 })).toBe(0);
  });

  it("percent = null не превращается в 0% и уступает плану", () => {
    const progress = { items: [{ subject_id: "s-1", percent: null }] };
    expect(overallPercent(progress, "s-1", { total: 4, passed: 1 })).toBe(25);
  });

  it("данных нет — null, карточка честно показывает «—»", () => {
    expect(overallPercent(null, "s-1", null)).toBeNull();
    expect(overallPercent({ items: [] }, "s-1", { total: 0, passed: 0 })).toBeNull();
    expect(overallPercent({}, undefined)).toBeNull();
  });
});
