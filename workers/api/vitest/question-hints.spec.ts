import { describe, expect, it } from "vitest";

/**
 * Подсказки в выдаче практикума.
 *
 * Проверяем главное поведение: сбой таблицы подсказок не должен ломать выдачу
 * вопросов — иначе ночной разбор, упавший по любой причине, оставит студента
 * без практикума.
 */
import { attachHints } from "../src/lib/question-hints";

const U = "11111111-1111-4111-8111-111111111111";
const Q1 = "aaaaaaaa-1111-4111-8111-111111111111";
const Q2 = "bbbbbbbb-2222-4222-8222-222222222222";

function fakeDb(rows: any[], error: any = null) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          in: async () => ({ data: rows, error }),
        }),
      }),
    }),
  };
}

describe("подсказки по вопросам", () => {
  it("серия приклеивается к нужному вопросу", async () => {
    const items = [{ id: Q1 }, { id: Q2 }];
    await attachHints(fakeDb([{ question_id: Q1, wrong_streak: 3 }]), U, items);
    expect(items).toEqual([{ id: Q1, wrong_streak: 3 }, { id: Q2, wrong_streak: 0 }]);
  });

  it("без строк подсказок серия нулевая, а не отсутствует", async () => {
    const items = [{ id: Q1 }];
    await attachHints(fakeDb([]), U, items);
    expect(items[0]).toEqual({ id: Q1, wrong_streak: 0 });
  });

  it("сбой чтения не ломает выдачу", async () => {
    const items = [{ id: Q1 }];
    const result = await attachHints(fakeDb([], { message: "нет таблицы" }), U, items);
    expect(result).toEqual([{ id: Q1 }]);
  });

  it("без базы и без вопросов возвращает как есть", async () => {
    expect(await attachHints(null, U, [{ id: Q1 }])).toEqual([{ id: Q1 }]);
    expect(await attachHints(fakeDb([]), U, [])).toEqual([]);
  });

  it("мусорные id не попадают в запрос", async () => {
    const items = [{ id: "" }, { id: null }, {}];
    const result = await attachHints(fakeDb([]), U, items as any);
    expect(result.length).toBe(3);
    expect(result.every((item: any) => item.wrong_streak === undefined)).toBe(true);
  });
});
