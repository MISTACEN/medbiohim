/**
 * Типы и константы тренажёра рисунка.
 *
 * Штрихи хранятся в логических пикселях (CSS px) относительно левого верхнего
 * угла холста. Физический размер canvas умножается на devicePixelRatio, поэтому
 * рисунок остаётся резким на Retina, а координаты не зависят от масштаба экрана.
 */

export type DrawTool = "pen" | "eraser";

export type Point = { x: number; y: number };

export type Stroke = {
  tool: DrawTool;
  color: string;
  width: number;
  points: Point[];
};

/** Шесть цветов из токенов проекта (--text, --primary, --accent, --danger, --success, --warning). */
export const DRAW_COLORS = [
  { id: "ink", label: "Тёмно-синий", value: "#0f172a" },
  { id: "primary", label: "Синий", value: "#2563eb" },
  { id: "accent", label: "Фиолетовый", value: "#7c3aed" },
  { id: "danger", label: "Красный", value: "#ef4444" },
  { id: "success", label: "Зелёный", value: "#10b981" },
  { id: "warning", label: "Оранжевый", value: "#f59e0b" },
] as const;

export const BRUSH_SIZES = [2, 4, 8] as const;

/** Цвет «бумаги»: холст всегда светлый, ластик рисует этим же цветом. */
export const PAPER_COLOR = "#ffffff";

export const FALLBACK_WIDTH = 800;
export const FALLBACK_HEIGHT = 480;

/** ~1.5 МБ: dataURL хранится в localStorage строкой UTF-16. */
export const MAX_IMAGE_CHARS = 1_500_000;

export function storageKey(questionId?: number): string {
  return `physiology-colloquium:draw:${questionId ?? "general"}`;
}
