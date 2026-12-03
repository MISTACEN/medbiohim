/**
 * Чистые операции над холстом: размер с учётом devicePixelRatio, отрисовка
 * штрихов, экспорт PNG и сохранение в localStorage.
 *
 * Все функции терпимы к отсутствию 2d-контекста (jsdom, старые браузеры):
 * компонент остаётся работоспособным, просто без рисунка.
 */

import {
  FALLBACK_HEIGHT,
  FALLBACK_WIDTH,
  MAX_IMAGE_CHARS,
  PAPER_COLOR,
  storageKey,
  type Point,
  type Stroke,
} from "./draw-types";

export type CanvasSize = { width: number; height: number };

export function pixelRatio(): number {
  if (typeof window === "undefined") return 1;
  const ratio = window.devicePixelRatio;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
}

/** Синхронизирует физический размер canvas с CSS-размером и dpr. */
export function syncCanvasSize(canvas: HTMLCanvasElement, ratio: number): CanvasSize {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width || FALLBACK_WIDTH));
  const height = Math.max(1, Math.round(rect.height || FALLBACK_HEIGHT));
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  return { width, height };
}

export function readPoint(canvas: HTMLCanvasElement, clientX: number, clientY: number): Point {
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.round(clientX - rect.left),
    y: Math.round(clientY - rect.top),
  };
}

function applyBrush(ctx: CanvasRenderingContext2D, stroke: Stroke, ratio: number): void {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = stroke.tool === "eraser" ? PAPER_COLOR : stroke.color;
  ctx.fillStyle = stroke.tool === "eraser" ? PAPER_COLOR : stroke.color;
  ctx.lineWidth = Math.max(1, stroke.width * ratio);
}

/** Дорисовывает один штрих (или точку-тап) на подготовленном контексте. */
export function paintStroke(
  ctx: CanvasRenderingContext2D | null,
  stroke: Stroke,
  ratio: number,
): void {
  if (!ctx) return;
  const [first, ...rest] = stroke.points;
  if (!first) return;
  ctx.save();
  applyBrush(ctx, stroke, ratio);
  if (rest.length === 0) {
    ctx.beginPath();
    ctx.arc(first.x, first.y, Math.max(1, ctx.lineWidth / 2), 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(first.x, first.y);
    for (const point of rest) ctx.lineTo(point.x, point.y);
    ctx.stroke();
  }
  ctx.restore();
}

/** Дорисовывает последний сегмент активного штриха без полной перерисовки. */
export function paintSegment(
  ctx: CanvasRenderingContext2D | null,
  stroke: Stroke,
  point: Point,
  ratio: number,
): void {
  if (!ctx) return;
  const previous = stroke.points[stroke.points.length - 2];
  if (!previous) {
    paintStroke(ctx, stroke, ratio);
    return;
  }
  ctx.save();
  applyBrush(ctx, stroke, ratio);
  ctx.beginPath();
  ctx.moveTo(previous.x, previous.y);
  ctx.lineTo(point.x, point.y);
  ctx.stroke();
  ctx.restore();
}

/** Полная перерисовка: бумага → восстановленный PNG → все штрихи. */
export function renderScene(
  ctx: CanvasRenderingContext2D | null,
  strokes: Stroke[],
  ratio: number,
  image: HTMLImageElement | null,
  size: CanvasSize,
): void {
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = PAPER_COLOR;
  ctx.fillRect(0, 0, size.width, size.height);
  if (image && image.complete !== false) {
    try {
      ctx.drawImage(image, 0, 0, size.width, size.height);
    } catch {
      /* изображение ещё не декодировано — рисуем без него */
    }
  }
  for (const stroke of strokes) paintStroke(ctx, stroke, ratio);
}

/** Экспорт в dataURL; null, если canvas недоступен или экспорт запрещён. */
export function exportCanvas(canvas: HTMLCanvasElement | null): string | null {
  if (!canvas || typeof canvas.toDataURL !== "function") return null;
  try {
    const url = canvas.toDataURL("image/png");
    return url && url.startsWith("data:image/") ? url : null;
  } catch {
    return null;
  }
}

export function loadDrawing(questionId?: number): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(storageKey(questionId));
  } catch {
    return null;
  }
}

/** Сохраняет рисунок; слишком крупный dataURL не сохраняется (лимит квоты). */
export function saveDrawing(questionId: number | undefined, dataUrl: string): boolean {
  if (typeof window === "undefined") return false;
  if (dataUrl.length > MAX_IMAGE_CHARS) return false;
  try {
    window.localStorage.setItem(storageKey(questionId), dataUrl);
    return true;
  } catch {
    return false;
  }
}

export function removeDrawing(questionId?: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(storageKey(questionId));
  } catch {
    /* приватный режим — не критично */
  }
}
