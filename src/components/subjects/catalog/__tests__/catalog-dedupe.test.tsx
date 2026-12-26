import { describe, expect, it } from "vitest";

import { dedupeSubjects, type Item } from "@/components/subjects/catalog/model";

const base: Item = { id: "1", name: "Физика", slug: "physics" };

describe("B-015: дубли предметов в каталоге", () => {
  it("одно название — одна карточка", () => {
    const items = dedupeSubjects([base, { ...base, id: "2" }]);
    expect(items).toHaveLength(1);
  });

  it("часы берутся из строки, где они заполнены", () => {
    const items = dedupeSubjects([
      { ...base, total_hours: null },
      { ...base, id: "2", total_hours: 108, credits: 3 },
    ]);
    expect(items[0]).toMatchObject({ total_hours: 108, credits: 3 });
  });

  it("уже заполненные часы не перетираются", () => {
    const items = dedupeSubjects([
      { ...base, total_hours: 144, credits: 4 },
      { ...base, id: "2", total_hours: 108, credits: 3 },
    ]);
    expect(items[0]).toMatchObject({ total_hours: 144, credits: 4 });
  });

  it("разные предметы остаются раздельно", () => {
    const items = dedupeSubjects([base, { id: "3", name: "Математический анализ", slug: "математический_анализ" }]);
    expect(items.map((s) => s.name)).toEqual(["Физика", "Математический анализ"]);
  });
});
