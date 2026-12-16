/**
 * У-805 «Image occlusion»: прятать области/подписи на схемах и повторять в SRS.
 *
 * Чистая геометрия без DOM: прямоугольники в долях 0..1, маски в процентах,
 * пересечения и видимость подписей — всё проверяется тестом.
 */

export type OcclusionRect = {
  id?: string;
  /** Доли 0..1 относительно картинки. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Маска (по умолчанию) или подпись, которую маски могут закрывать. */
  kind?: "mask" | "label";
  /** Текст подписи (для kind: "label"). */
  label?: string;
};

export type PixelRect = {
  id?: string;
  /** Координаты в пикселях исходной картинки. */
  x: number;
  y: number;
  w: number;
  h: number;
  kind?: "mask" | "label";
  label?: string;
};

export type MaskCssStyle = {
  left: string;
  top: string;
  width: string;
  height: string;
  zIndex: number;
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function round(value: number, digits = 6): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

type Box = { x: number; y: number; w: number; h: number };

/**
 * Площадь пересечения двух прямоугольников в одних единицах (для долей —
 * 0..1; у одинаковых прямоугольников 1×1 это 1). Не пересекаются — 0.
 */
export function rectOverlap(a: Box, b: Box): number {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  const width = right - left;
  const height = bottom - top;
  if (width <= 0 || height <= 0) return 0;
  return round(width * height);
}

/**
 * Переводит пиксельные прямоугольники в доли 0..1: клампит по границам
 * картинки и выбрасывает вырожденные (нулевая/отрицательная площадь после
 * обрезки) и нечисловые.
 */
export function normalizeRects(rects: readonly PixelRect[], width: number, height: number): OcclusionRect[] {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return [];
  const out: OcclusionRect[] = [];
  for (const rect of rects ?? []) {
    if (!rect) continue;
    const x = Number(rect.x);
    const y = Number(rect.y);
    const w = Number(rect.w);
    const h = Number(rect.h);
    if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) continue;

    const x0 = clamp01(x / width);
    const y0 = clamp01(y / height);
    const x1 = clamp01((x + w) / width);
    const y1 = clamp01((y + h) / height);
    const nw = round(x1 - x0);
    const nh = round(y1 - y0);
    if (nw <= 0 || nh <= 0) continue;

    const normalized: OcclusionRect = { x: round(x0), y: round(y0), w: nw, h: nh };
    if (rect.id !== undefined) normalized.id = rect.id;
    if (rect.kind) normalized.kind = rect.kind;
    if (rect.label !== undefined) normalized.label = rect.label;
    out.push(normalized);
  }
  return out;
}

function pct(value: number): string {
  return `${Math.round(clamp01(value) * 10_000) / 100}%`;
}

/** CSS-стиль маски для абсолютно позиционированного слоя поверх картинки. */
export function maskRectForReview(rect: Box, index: number): MaskCssStyle {
  const x = clamp01(Number(rect?.x));
  const y = clamp01(Number(rect?.y));
  const w = clamp01(Number(rect?.w));
  const h = clamp01(Number(rect?.h));
  // Маска не должна вылезать за правый/нижний край картинки.
  const right = clamp01(x + w) - x;
  const bottom = clamp01(y + h) - y;
  return {
    left: pct(x),
    top: pct(y),
    width: pct(Math.max(0, right)),
    height: pct(Math.max(0, bottom)),
    zIndex: 10 + (Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0),
  };
}

/**
 * Какие подписи не закрыты масками. `rects` — все прямоугольники карточки
 * (маски и подписи), `hidden` — маски, которые сейчас скрывают картинку.
 * Подпись считается закрытой, если маска накрывает её центр или больше
 * половины её площади.
 */
export function visibleLabelRects(
  rects: readonly OcclusionRect[],
  hidden: readonly OcclusionRect[],
): OcclusionRect[] {
  const labels = (rects ?? []).filter((rect) => rect?.kind === "label");
  if (labels.length === 0) return [];
  const masks = (hidden ?? []).filter(Boolean);
  if (masks.length === 0) return [...labels];

  return labels.filter((label) => {
    const centerX = label.x + label.w / 2;
    const centerY = label.y + label.h / 2;
    const labelArea = Math.max(0, label.w) * Math.max(0, label.h);
    for (const mask of masks) {
      const centerInside =
        centerX >= mask.x && centerX <= mask.x + mask.w && centerY >= mask.y && centerY <= mask.y + mask.h;
      if (centerInside) return false;
      if (labelArea > 0 && rectOverlap(label, mask) >= labelArea * 0.5) return false;
    }
    return true;
  });
}
