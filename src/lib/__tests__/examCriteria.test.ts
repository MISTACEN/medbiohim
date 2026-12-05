import { describe, expect, it } from "vitest";

import {
  computeExamCriteriaTotal,
  EXAM_CRITERIA,
  EXAM_CRITERIA_MAX,
  isExamCriteriaScore,
} from "@/lib/histology/examCriteria";

describe("examCriteria: шкала 0–3", () => {
  it("описывает все четыре балла от «неверно» до «полно»", () => {
    expect(EXAM_CRITERIA.map((item) => item.score)).toEqual([0, 1, 2, 3]);
    expect(EXAM_CRITERIA[0].title).toBe("Неверно");
    expect(EXAM_CRITERIA[1].title).toBe("Частично");
    expect(EXAM_CRITERIA[2].title).toBe("Верно с недочётами");
    expect(EXAM_CRITERIA[3].title).toBe("Полно");
    for (const item of EXAM_CRITERIA) expect(item.description.length).toBeGreaterThan(0);
    expect(EXAM_CRITERIA_MAX).toBe(3);
  });

  it("принимает только целые баллы 0–3", () => {
    for (const value of [0, 1, 2, 3]) expect(isExamCriteriaScore(value)).toBe(true);
    for (const value of [-1, 4, 2.5, "3", null, undefined]) expect(isExamCriteriaScore(value)).toBe(false);
  });
});

describe("examCriteria: сумма и процент", () => {
  it("суммирует выставленные баллы и считает процент от максимума", () => {
    expect(computeExamCriteriaTotal([3, 2])).toEqual({
      sum: 5,
      max: 6,
      percent: 83,
      graded: 2,
      complete: false,
    });
    expect(computeExamCriteriaTotal([3, 3, 0])).toEqual({
      sum: 6,
      max: 9,
      percent: 67,
      graded: 3,
      complete: false,
    });
  });

  it("отмечает полный максимум и пропускает неоценённые ответы", () => {
    expect(computeExamCriteriaTotal([3, 3])).toMatchObject({ sum: 6, max: 6, percent: 100, complete: true });
    expect(computeExamCriteriaTotal([null, undefined, 2])).toMatchObject({ sum: 2, max: 3, percent: 67, graded: 1 });
  });

  it("пустой список не делит на ноль", () => {
    expect(computeExamCriteriaTotal([])).toEqual({ sum: 0, max: 0, percent: 0, graded: 0, complete: false });
    expect(computeExamCriteriaTotal(undefined as unknown as number[])).toEqual({
      sum: 0,
      max: 0,
      percent: 0,
      graded: 0,
      complete: false,
    });
  });
});
