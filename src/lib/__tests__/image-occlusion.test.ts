import { describe, expect, it } from "vitest";
import {
  maskRectForReview,
  normalizeRects,
  rectOverlap,
  visibleLabelRects,
  type OcclusionRect,
  type PixelRect,
} from "@/lib/image-occlusion";

/** У-805: image occlusion — нормализация, пересечения, маски в процентах. */

describe("normalizeRects", () => {
  it("переводит пиксели в доли 0..1", () => {
    const out = normalizeRects([{ x: 80, y: 60, w: 160, h: 120, id: "m1" }], 800, 600);
    expect(out).toEqual([{ x: 0.1, y: 0.1, w: 0.2, h: 0.2, id: "m1" }]);
  });

  it("клампит выходящие за картинку прямоугольники", () => {
    const out = normalizeRects([{ x: -50, y: 500, w: 200, h: 300 }], 800, 600);
    expect(out).toHaveLength(1);
    expect(out[0].x).toBe(0);
    expect(out[0].y).toBeCloseTo(0.833333, 5);
    expect(out[0].w).toBeCloseTo(0.1875, 5);
    expect(out[0].h).toBeCloseTo(0.166667, 5);
    expect(out[0].x + out[0].w).toBeLessThanOrEqual(1);
    expect(out[0].y + out[0].h).toBeLessThanOrEqual(1);
  });

  it("выбрасывает вырожденные и нечисловые прямоугольники", () => {
    const rects: PixelRect[] = [
      { x: 10, y: 10, w: 0, h: 20 },
      { x: 10, y: 10, w: 20, h: -5 },
      { x: 900, y: 10, w: 50, h: 50 },
      { x: Number.NaN, y: 0, w: 10, h: 10 },
      { x: 10, y: 10, w: 20, h: 20 },
    ];
    const out = normalizeRects(rects, 800, 600);
    expect(out).toHaveLength(1);
    expect(out[0]).toEqual({ x: 0.0125, y: 0.016667, w: 0.025, h: 0.033333 });
  });

  it("без размеров картинки или с нулевыми — пусто", () => {
    expect(normalizeRects([{ x: 0, y: 0, w: 10, h: 10 }], 0, 600)).toEqual([]);
    expect(normalizeRects([{ x: 0, y: 0, w: 10, h: 10 }], 800, -1)).toEqual([]);
  });
});

describe("rectOverlap", () => {
  const a = { x: 0.1, y: 0.1, w: 0.4, h: 0.4 };

  it("одинаковые прямоугольники — вся площадь", () => {
    expect(rectOverlap(a, a)).toBeCloseTo(0.16, 6);
  });

  it("непересекающиеся — ноль", () => {
    expect(rectOverlap(a, { x: 0.6, y: 0.6, w: 0.2, h: 0.2 })).toBe(0);
    expect(rectOverlap(a, { x: 0.5, y: 0.1, w: 0.2, h: 0.2 })).toBe(0);
  });

  it("частичное пересечение — площадь общей части", () => {
    expect(rectOverlap(a, { x: 0.3, y: 0.3, w: 0.4, h: 0.4 })).toBeCloseTo(0.04, 6);
    expect(rectOverlap(a, { x: 0.1, y: 0.1, w: 0.2, h: 0.4 })).toBeCloseTo(0.08, 6);
  });
});

describe("maskRectForReview", () => {
  it("отдаёт CSS-стиль в процентах", () => {
    expect(maskRectForReview({ x: 0.1, y: 0.2, w: 0.25, h: 0.5 }, 0)).toEqual({
      left: "10%",
      top: "20%",
      width: "25%",
      height: "50%",
      zIndex: 10,
    });
  });

  it("не выпускает маску за границы картинки", () => {
    const style = maskRectForReview({ x: 0.8, y: 0.9, w: 0.5, h: 0.5 }, 3);
    expect(style.left).toBe("80%");
    expect(style.width).toBe("20%");
    expect(style.height).toBe("10%");
    expect(style.zIndex).toBe(13);
  });
});

describe("visibleLabelRects", () => {
  const labelA: OcclusionRect = { id: "a", x: 0.1, y: 0.1, w: 0.2, h: 0.1, kind: "label", label: "Ядро" };
  const labelB: OcclusionRect = { id: "b", x: 0.7, y: 0.7, w: 0.2, h: 0.1, kind: "label", label: "Мембрана" };
  const maskOverA: OcclusionRect = { id: "m1", x: 0.05, y: 0.05, w: 0.3, h: 0.2, kind: "mask" };
  const rects = [labelA, labelB, maskOverA];

  it("все подписи видны, когда масок нет", () => {
    expect(visibleLabelRects(rects, [])).toHaveLength(2);
  });

  it("закрытая маской подпись скрыта, остальные видны", () => {
    const visible = visibleLabelRects(rects, [maskOverA]);
    expect(visible.map((r) => r.id)).toEqual(["b"]);
  });

  it("маска рядом с подписью её не закрывает", () => {
    const near: OcclusionRect = { x: 0.35, y: 0.1, w: 0.2, h: 0.1, kind: "mask" };
    expect(visibleLabelRects(rects, [near]).map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("маска, накрывшая меньше половины и не центр, подпись не прячет", () => {
    const corner: OcclusionRect = { x: 0.1, y: 0.1, w: 0.05, h: 0.05, kind: "mask" };
    expect(visibleLabelRects(rects, [corner]).map((r) => r.id)).toEqual(["a", "b"]);
  });
});
