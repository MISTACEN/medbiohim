import { describe, expect, it } from "vitest";

import {
  FIRST_DIAGNOSTICUM,
  MAX_SET_ITEMS,
  mapSetRows,
  normalizeSetItems,
} from "@/shared/diagnosticum/sets-core";

/**
 * Тесты чистятся от воркерных импортов специально: `src/**` не должен тянуть
 * `workers/api/**`, иначе корневой typecheck в CI падает на hono и supabase-js.
 */

describe("состав набора: нормализация", () => {
  it("сохраняет порядок и обрезает номер позиции", () => {
    const items = normalizeSetItems([
      { exam: "1.1", key: "cytology-fat-inclusions" },
      { exam: "очень длинный номер позиции", key: "cytology-mitosis" },
    ]);
    expect(items?.map((item) => item.key)).toEqual(["cytology-fat-inclusions", "cytology-mitosis"]);
    expect(items?.[0].exam).toBe("1.1");
    expect(items?.[1].exam.length).toBeLessThanOrEqual(16);
  });

  it("выкидывает дубликаты и пустые ключи", () => {
    const items = normalizeSetItems([
      { exam: "1.1", key: "cytology-mitosis" },
      { exam: "1.2", key: "cytology-mitosis" },
      { exam: "1.3", key: "" },
      { exam: "1.4", key: "   " },
      { exam: "1.5", key: "ct-tendon" },
    ]);
    expect(items?.map((item) => item.key)).toEqual(["cytology-mitosis", "ct-tendon"]);
  });

  it("ограничивает набор лимитом", () => {
    const input = Array.from({ length: MAX_SET_ITEMS + 20 }, (_, index) => ({
      exam: String(index),
      key: `key-${index}`,
    }));
    expect(normalizeSetItems(input)).toHaveLength(MAX_SET_ITEMS);
  });

  it("не массив — не набор", () => {
    expect(normalizeSetItems(null)).toBeNull();
    expect(normalizeSetItems("cytology-mitosis")).toBeNull();
    expect(normalizeSetItems({ key: "x" })).toBeNull();
  });
});

describe("наборы из базы", () => {
  it("мапит строки и отбрасывает позиции без ключа", () => {
    const sets = mapSetRows([
      {
        id: "first",
        title: "Первая диагностика",
        items: [
          { exam: "1.1", key: "cytology-fat-inclusions" },
          { exam: "", key: "cytology-mitosis" },
          { exam: "9.9", key: "" },
        ],
      },
    ]);
    expect(sets).toHaveLength(1);
    expect(sets[0].items).toEqual([
      { exam: "1.1", key: "cytology-fat-inclusions" },
      { exam: "", key: "cytology-mitosis" },
    ]);
  });

  it("строка без валидных позиций не считается набором", () => {
    expect(mapSetRows([{ id: "first", title: "Пустой", items: [{ key: "" }] }])).toEqual([]);
  });

  it("пусто или не массив — пустой список (фолбэк делает вызывающий)", () => {
    expect(mapSetRows([])).toEqual([]);
    expect(mapSetRows(null)).toEqual([]);
  });
});

describe("набор из кода", () => {
  it("«Первая диагностика» — 19 позиций без дублей", () => {
    const keys = FIRST_DIAGNOSTICUM.items.map((item) => item.key);
    expect(keys).toHaveLength(19);
    expect(new Set(keys).size).toBe(19);
    expect(FIRST_DIAGNOSTICUM.items[0]).toEqual({ exam: "1.1", key: "cytology-fat-inclusions" });
  });
});
