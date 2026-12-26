import { describe, expect, it } from "vitest";
import {
  addMaskAtPoint,
  DEMO_OCCLUSION_LABELS,
  DEMO_OCCLUSION_RECTS,
  demoOcclusionImageUrl,
  OCCLUSION_STUDIO_LIMIT,
  removeMaskAt,
} from "@/lib/occlusion-studio";
import type { OcclusionRect } from "@/lib/image-occlusion";

/** Студия «Схемы и маски»: маски в долях 0..1, демо-схема рефлекторной дуги. */

describe("addMaskAtPoint", () => {
  it("ставит маску центром в точку клика и не выходит за края", () => {
    const out = addMaskAtPoint([], 0.5, 0.5);
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe("mask");
    expect(out[0].x).toBeCloseTo(0.41, 4);
    expect(out[0].y).toBeCloseTo(0.4675, 4);
    expect(out[0].w).toBeCloseTo(0.18, 4);
    expect(out[0].h).toBeCloseTo(0.065, 4);
  });

  it("прижимает маску к границе у края снимка", () => {
    const out = addMaskAtPoint([], 0.01, 0.99);
    expect(out[0].x).toBe(0);
    expect(out[0].y + out[0].h).toBeCloseTo(1, 4);
    expect(out[0].x + out[0].w).toBeLessThanOrEqual(1);
  });

  it("не добавляет маску по нечисловой точке и не трогает исходный список", () => {
    const base: OcclusionRect[] = [{ id: "a", x: 0.1, y: 0.1, w: 0.2, h: 0.2 }];
    expect(addMaskAtPoint(base, Number.NaN, 0.5)).toEqual(base);
    const added = addMaskAtPoint(base, 0.5, 0.5);
    expect(added).toHaveLength(2);
    expect(base).toHaveLength(1);
    expect(new Set(added.map((r) => r.id)).size).toBe(2);
  });

  it("уважает лимит студии", () => {
    let rects: OcclusionRect[] = [];
    for (let i = 0; i < OCCLUSION_STUDIO_LIMIT + 5; i += 1) {
      rects = addMaskAtPoint(rects, 0.2 + (i % 5) * 0.1, 0.3);
    }
    expect(rects).toHaveLength(OCCLUSION_STUDIO_LIMIT);
  });
});

describe("removeMaskAt", () => {
  const rects: OcclusionRect[] = [
    { id: "m1", x: 0, y: 0, w: 0.1, h: 0.1 },
    { id: "m2", x: 0.2, y: 0.2, w: 0.1, h: 0.1 },
    { id: "m3", x: 0.4, y: 0.4, w: 0.1, h: 0.1 },
  ];

  it("удаляет маску по индексу", () => {
    expect(removeMaskAt(rects, 1).map((r) => r.id)).toEqual(["m1", "m3"]);
    expect(rects).toHaveLength(3);
  });

  it("индекс вне диапазона — без изменений", () => {
    expect(removeMaskAt(rects, -1).map((r) => r.id)).toEqual(["m1", "m2", "m3"]);
    expect(removeMaskAt(rects, 3).map((r) => r.id)).toEqual(["m1", "m2", "m3"]);
  });
});

describe("демо-схема рефлекторной дуги", () => {
  it("четыре подписи и четыре маски, все внутри 0..1", () => {
    expect(DEMO_OCCLUSION_LABELS).toHaveLength(4);
    expect(DEMO_OCCLUSION_RECTS).toHaveLength(4);
    expect(DEMO_OCCLUSION_LABELS.map((r) => r.label)).toEqual(["Рецептор", "Афферент", "ЦНС", "Эффектор"]);
    for (const rect of [...DEMO_OCCLUSION_LABELS, ...DEMO_OCCLUSION_RECTS]) {
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.y).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.w).toBeLessThanOrEqual(1);
      expect(rect.y + rect.h).toBeLessThanOrEqual(1);
    }
    expect(DEMO_OCCLUSION_RECTS.every((r) => r.kind === "mask")).toBe(true);
    expect(DEMO_OCCLUSION_LABELS.every((r) => r.kind === "label")).toBe(true);
    const ids = [...DEMO_OCCLUSION_LABELS, ...DEMO_OCCLUSION_RECTS].map((r) => r.id);
    expect(new Set(ids).size).toBe(8);
  });

  it("маски перекрывают свои подписи", () => {
    DEMO_OCCLUSION_RECTS.forEach((mask, index) => {
      const label = DEMO_OCCLUSION_LABELS[index];
      expect(mask.x).toBeLessThanOrEqual(label.x);
      expect(mask.y).toBeLessThanOrEqual(label.y);
      expect(mask.x + mask.w).toBeGreaterThanOrEqual(label.x + label.w);
      expect(mask.y + mask.h).toBeGreaterThanOrEqual(label.y + label.h);
    });
  });

  it("картинка — inline SVG data URL, без внешних ссылок", () => {
    const url = demoOcclusionImageUrl();
    expect(url.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    const svg = decodeURIComponent(url.slice("data:image/svg+xml;charset=utf-8,".length));
    expect(svg).toContain("<svg");
    expect(svg).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
  });
});
