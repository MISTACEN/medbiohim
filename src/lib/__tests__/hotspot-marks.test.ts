import { describe, expect, it } from "vitest";

import {
  HOTSPOT_HIT_RADIUS,
  HOTSPOT_MARK_LIMIT,
  hotspotHitTest,
  hotspotStep,
  toHotspotMarks,
} from "@/shared/histology/hotspot-marks";

/**
 * П. 31: интерактивные указатели. Правила показа и попадания кликом — чистые,
 * без DOM; компонент `HotspotLayer` только рисует их.
 */
describe("toHotspotMarks", () => {
  it("нумерует указатели и переводит доли в проценты", () => {
    const marks = toHotspotMarks([
      { x: 0.5, y: 0.25, label: "Ядро", structure: "nucleus" },
      { x: "0,75", y: "1", label: "Цитоплазма" },
    ]);
    expect(marks).toEqual([
      { index: 1, x: 0.5, y: 0.25, left: "50%", top: "25%", label: "Ядро", structure: "nucleus" },
      { index: 2, x: 0.75, y: 1, left: "75%", top: "100%", label: "Цитоплазма", structure: "" },
    ]);
  });

  it("выбрасывает указатели без подписи и с координатами вне 0–1", () => {
    const marks = toHotspotMarks([
      { x: 0.1, y: 0.1, label: "" },
      { x: 1.5, y: 0.1, label: "Мимо" },
      { x: 0.2, y: 0.2, label: "  Муцин  " },
    ]);
    expect(marks.map((mark) => [mark.index, mark.label])).toEqual([[1, "Муцин"]]);
  });

  it("обрезает подпись и структуру до серверных пределов", () => {
    const marks = toHotspotMarks([
      { x: 0.5, y: 0.5, label: "а".repeat(200), structure: "б".repeat(200) },
    ]);
    expect(marks[0].label).toHaveLength(120);
    expect(marks[0].structure).toHaveLength(80);
  });

  it("не массив и пустой массив — пусто", () => {
    expect(toHotspotMarks(null)).toEqual([]);
    expect(toHotspotMarks("{}")).toEqual([]);
    expect(toHotspotMarks([])).toEqual([]);
  });

  it("держит предел 60 указателей", () => {
    const many = Array.from({ length: HOTSPOT_MARK_LIMIT + 5 }, (_, i) => ({
      x: 0.5,
      y: 0.5,
      label: `Структура ${i + 1}`,
    }));
    expect(toHotspotMarks(many)).toHaveLength(HOTSPOT_MARK_LIMIT);
  });
});

describe("hotspotHitTest", () => {
  const marks = [
    { x: 0.2, y: 0.2 },
    { x: 0.5, y: 0.5 },
    { x: 0.8, y: 0.2 },
  ];

  it("точное попадание в указатель", () => {
    expect(hotspotHitTest(marks, { x: 0.5, y: 0.5 })).toBe(1);
  });

  it("клик рядом (в пределах радиуса) попадает в ближайший", () => {
    expect(hotspotHitTest(marks, { x: 0.52, y: 0.51 })).toBe(1);
    expect(hotspotHitTest(marks, { x: 0.81, y: 0.18 })).toBe(2);
  });

  it("клик мимо — null, случайный указатель не выбирается", () => {
    expect(hotspotHitTest(marks, { x: 0.35, y: 0.35 })).toBeNull();
    expect(hotspotHitTest(marks, { x: 0, y: 1 })).toBeNull();
  });

  it("из двух близких выбирается тот, что ближе", () => {
    const near = [
      { x: 0.5, y: 0.5 },
      { x: 0.52, y: 0.5 },
    ];
    expect(hotspotHitTest(near, { x: 0.511, y: 0.5 }, 0.05)).toBe(1);
  });

  it("радиус по умолчанию — 4 % и настраивается", () => {
    expect(HOTSPOT_HIT_RADIUS).toBe(0.04);
    expect(hotspotHitTest(marks, { x: 0.5, y: 0.57 })).toBeNull();
    expect(hotspotHitTest(marks, { x: 0.5, y: 0.57 }, 0.1)).toBe(1);
  });

  it("пустой список или нечисловой клик — null", () => {
    expect(hotspotHitTest([], { x: 0.5, y: 0.5 })).toBeNull();
    expect(hotspotHitTest(marks, { x: Number.NaN, y: 0.5 })).toBeNull();
  });
});

describe("hotspotStep", () => {
  it("идёт по кругу в обе стороны", () => {
    expect(hotspotStep(3, 0, 1)).toBe(1);
    expect(hotspotStep(3, 2, 1)).toBe(0);
    expect(hotspotStep(3, 0, -1)).toBe(2);
  });

  it("без выбора: вперёд — первый, назад — последний", () => {
    expect(hotspotStep(3, null, 1)).toBe(0);
    expect(hotspotStep(3, null, -1)).toBe(2);
  });

  it("нет указателей — null", () => {
    expect(hotspotStep(0, null, 1)).toBeNull();
    expect(hotspotStep(2, 5, 1)).toBe(0);
  });
});
