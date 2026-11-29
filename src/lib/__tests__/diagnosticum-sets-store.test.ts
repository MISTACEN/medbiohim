import { describe, expect, it } from "vitest";

import { loadActiveSets } from "../../../workers/api/src/routes/diagnosticum/sets-store";
import { FIRST_DIAGNOSTICUM } from "../../../workers/api/src/routes/diagnosticum/sets";

/** Заглушка Supabase-клиента: только цепочка from/select/eq/order. */
function fakeClient(result: { data: unknown; error: unknown }) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => Promise.resolve(result),
        }),
      }),
    }),
  } as never;
}

describe("наборы из базы", () => {
  it("читает активный набор и отбрасывает позиции без ключа", async () => {
    const sets = await loadActiveSets(
      fakeClient({
        error: null,
        data: [
          {
            id: "first",
            title: "Первая диагностика",
            items: [
              { exam: "1.1", key: "cytology-fat-inclusions" },
              { exam: "", key: "cytology-mitosis" },
              { exam: "9.9", key: "" },
            ],
          },
        ],
      }),
    );
    expect(sets).toHaveLength(1);
    expect(sets[0].title).toBe("Первая диагностика");
    expect(sets[0].items).toEqual([
      { exam: "1.1", key: "cytology-fat-inclusions" },
      { exam: "", key: "cytology-mitosis" },
    ]);
  });

  it("ошибка чтения не ломает диагностикум — работает набор из кода", async () => {
    const sets = await loadActiveSets(
      fakeClient({ data: null, error: { code: "42501", message: "permission denied" } }),
    );
    expect(sets).toEqual([FIRST_DIAGNOSTICUM]);
  });

  it("пустая таблица — тот же фолбэк, раздел не исчезает", async () => {
    const sets = await loadActiveSets(fakeClient({ data: [], error: null }));
    expect(sets).toEqual([FIRST_DIAGNOSTICUM]);
  });

  it("строка без позиций не считается набором", async () => {
    const sets = await loadActiveSets(
      fakeClient({ error: null, data: [{ id: "first", title: "Пустой", items: [{ key: "" }] }] }),
    );
    expect(sets).toEqual([FIRST_DIAGNOSTICUM]);
  });
});
