/**
 * Подписи структур на снимке препарата (п. 30 кампании: «Добавить подписи
 * структур на изображениях»).
 *
 * Точки хранит таблица `caption_points` (редактор — `/admin/hotspots`):
 * текст подписи и координаты долями 0–1. До этого модуля точки читал только
 * редактор, а студент не видел их нигде. Здесь — чистое правило показа: что
 * считать годной подписью, как пронумеровать маркеры и в какие проценты
 * превратить координаты, чтобы снимок масштабировался без пересчёта.
 *
 * Модуль без импортов и только со стираемым синтаксисом TS: его можно читать
 * скриптом `node` напрямую (как `endpoints.ts`).
 */

/** Больше 40 подписей на один снимок сервер не принимает (`caption-points-model.ts`). */
export const CAPTION_MARK_LIMIT = 40;
/** Длина текста подписи — та же, что в БД и в редакторе. */
export const CAPTION_MARK_TEXT_LIMIT = 200;

const SCALE = 10000;

export type CaptionMark = {
  /** Номер маркера на снимке и в легенде: 1, 2, 3… */
  index: number;
  text: string;
  x: number;
  y: number;
  /** Готовые проценты для `left`/`top` абсолютного маркера. */
  left: string;
  top: string;
};

function fraction(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  const numeric = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 1) return null;
  return Math.round(numeric * SCALE) / SCALE;
}

function percent(value: number): string {
  return `${Math.round(value * SCALE) / 100}%`;
}

/**
 * Строки `caption_points` → маркеры для отрисовки. Мусор (пустой текст, длинный
 * текст, координаты вне 0–1, повтор текста) отбрасывается: одна плохая строка
 * не должна ронять весь слой подписей. Порядок — как пришёл, номера сквозные
 * 1…N, поэтому номер на снимке совпадает с номером в легенде.
 */
export function toCaptionMarks(points: unknown): CaptionMark[] {
  if (!Array.isArray(points)) return [];
  const marks: CaptionMark[] = [];
  const seen = new Set<string>();
  for (const raw of points) {
    if (marks.length >= CAPTION_MARK_LIMIT) break;
    if (!raw || typeof raw !== "object") continue;
    const row = raw as { caption_text?: unknown; x?: unknown; y?: unknown };
    const text = String(row.caption_text ?? "").trim();
    if (!text || text.length > CAPTION_MARK_TEXT_LIMIT) continue;
    if (seen.has(text)) continue;
    const x = fraction(row.x);
    const y = fraction(row.y);
    if (x === null || y === null) continue;
    seen.add(text);
    marks.push({ index: marks.length + 1, text, x, y, left: percent(x), top: percent(y) });
  }
  return marks;
}
