import { describe, expect, it } from "vitest";

import { normalizeItems } from "../../../workers/api/src/routes/admin/diagnosticum-sets";

describe("состав набора: нормализация", () => {
  it("сохраняет порядок и обрезает номер позиции", () => {
    const items = normalizeItems([
      { exam: "1.1", key: "cytology-fat-inclusions" },
      { exam: "очень длинный номер позиции", key: "cytology-mitosis" },
    ]);
    expect(items?.map((item) => item.key)).toEqual(["cytology-fat-inclusions", "cytology-mitosis"]);
    expect(items?.[0].exam).toBe("1.1");
    expect(items?.[1].exam.length).toBeLessThanOrEqual(16);
    expect(items?.[1].exam.startsWith("очень длинный")).toBe(true);
  });

  it("выкидывает дубликаты и пустые ключи", () => {
    const items = normalizeItems([
      { exam: "1.1", key: "cytology-mitosis" },
      { exam: "1.2", key: "cytology-mitosis" },
      { exam: "1.3", key: "" },
      { exam: "1.4", key: "   " },
      { exam: "1.5", key: "ct-tendon" },
    ]);
    expect(items?.map((item) => item.key)).toEqual(["cytology-mitosis", "ct-tendon"]);
  });

  it("ограничивает набор 60 позициями", () => {
    const input = Array.from({ length: 80 }, (_, index) => ({ exam: String(index), key: `key-${index}` }));
    expect(normalizeItems(input)).toHaveLength(60);
  });

  it("не массив — не набор", () => {
    expect(normalizeItems(null)).toBeNull();
    expect(normalizeItems("cytology-mitosis")).toBeNull();
    expect(normalizeItems({ key: "x" })).toBeNull();
  });
});
