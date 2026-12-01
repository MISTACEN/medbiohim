import { describe, expect, it } from "vitest";

import { testCoverage } from "../model";

describe("охват тестирований (B-037)", () => {
  it("считает процент по людям, а не по попыткам", () => {
    expect(testCoverage([{ students_targeted: 20, completed: 15 }])).toEqual({
      targeted: 20,
      completed: 15,
      percent: 75,
      inconsistent: false,
    });
  });

  it("3 сдачи на 1 назначенного — дефект выборки, а не 300% охвата", () => {
    const result = testCoverage([{ students_targeted: 1, completed: 3 }]);
    expect(result.inconsistent).toBe(true);
    expect(result.percent).toBeNull();
    // Процент не обрезается до 100: показывать «100%» при 3 из 1 — та же ложь.
    expect(result.percent).not.toBe(100);
  });

  it("суммирует назначения и ловит переполнение в любом из них", () => {
    expect(testCoverage([
      { students_targeted: 10, completed: 4 },
      { students_targeted: 5, completed: 5 },
    ])).toMatchObject({ targeted: 15, completed: 9, percent: 60, inconsistent: false });

    expect(testCoverage([
      { students_targeted: 0, completed: 0 },
      { students_targeted: 2, completed: 2 },
    ])).toMatchObject({ targeted: 2, completed: 2, percent: 100, inconsistent: false });
  });

  it("без назначений процента нет и дефекта нет", () => {
    expect(testCoverage([])).toEqual({ targeted: 0, completed: 0, percent: null, inconsistent: false });
  });

  it("мусорные значения не ломают счёт", () => {
    expect(testCoverage([{ students_targeted: null, completed: undefined }])).toEqual({
      targeted: 0,
      completed: 0,
      percent: null,
      inconsistent: false,
    });
  });
});
