/**
 * Интерактивные указатели на снимке (п. 31 кампании: «Добавить интерактивные
 * указатели (hotspots)»).
 *
 * Указатели препарата — jsonb-массив `{x, y, label, structure}` в координатах
 * долей 0–1 (колонка `hotspots` карточки и `trainer_card_images.hotspots`).
 * Просмотрщик атласа рисовал их неподвижными кружками с `title`: на телефоне
 * `title` не показывается вовсе, а подпись из легенды с маркером не связана.
 *
 * Здесь — чистое правило взаимодействия: какие указатели годятся к показу,
 * какой из них ближе к клику (клик по снимку рядом с указателем тоже попадает
 * в него) и как перебирать их с клавиатуры. Без DOM — проверяется юнит-тестами.
 * Модуль без импортов, только стираемый TS: читается скриптом `node` напрямую.
 */

/** Столько указателей на изображение принимает сервер (`trainers/shared.ts`). */
export const HOTSPOT_MARK_LIMIT = 60;
export const HOTSPOT_LABEL_LIMIT = 120;
export const HOTSPOT_STRUCTURE_LIMIT = 80;
/**
 * Радиус попадания кликом — 4 % стороны снимка. Маркер на экране ~20 px, а
 * снимок в атласе 600–1200 px, поэтому «рядом с маркером» и «мимо» различимы.
 */
export const HOTSPOT_HIT_RADIUS = 0.04;

const SCALE = 10000;

export type HotspotMark = {
  /** Номер маркера и строки легенды: 1, 2, 3… */
  index: number;
  x: number;
  y: number;
  left: string;
  top: string;
  label: string;
  structure: string;
};

export type HotspotPoint = { x: number; y: number };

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
 * Сырой jsonb → годные указатели. Правила те же, что у серверного
 * `normalizeHotspots`: координаты 0–1, подпись обрезается до 120 символов,
 * пустая подпись отбрасывается (иначе в легенде пустая строка без смысла).
 */
export function toHotspotMarks(hotspots: unknown): HotspotMark[] {
  if (!Array.isArray(hotspots)) return [];
  const marks: HotspotMark[] = [];
  for (const raw of hotspots) {
    if (marks.length >= HOTSPOT_MARK_LIMIT) break;
    if (!raw || typeof raw !== "object") continue;
    const row = raw as { x?: unknown; y?: unknown; label?: unknown; structure?: unknown };
    const x = fraction(row.x);
    const y = fraction(row.y);
    if (x === null || y === null) continue;
    const label = String(row.label ?? "").trim().slice(0, HOTSPOT_LABEL_LIMIT);
    if (!label) continue;
    const structure = String(row.structure ?? "").trim().slice(0, HOTSPOT_STRUCTURE_LIMIT);
    marks.push({ index: marks.length + 1, x, y, left: percent(x), top: percent(y), label, structure });
  }
  return marks;
}

/**
 * Ближайший указатель к точке клика (доли 0–1) в пределах радиуса.
 * Возвращает позицию в массиве `marks` или `null`, если рядом ничего нет:
 * клик мимо не должен выбирать случайную структуру.
 */
export function hotspotHitTest(
  marks: ReadonlyArray<Pick<HotspotMark, "x" | "y">>,
  point: HotspotPoint,
  radius: number = HOTSPOT_HIT_RADIUS,
): number | null {
  if (!Array.isArray(marks) || !marks.length) return null;
  const px = Number(point?.x);
  const py = Number(point?.y);
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
  const limit = Number.isFinite(radius) && radius > 0 ? radius : HOTSPOT_HIT_RADIUS;
  let best: number | null = null;
  let bestDistance = Infinity;
  for (let position = 0; position < marks.length; position += 1) {
    const dx = Number(marks[position].x) - px;
    const dy = Number(marks[position].y) - py;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance <= limit && distance < bestDistance) {
      best = position;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Соседний указатель по кругу: стрелки ←/→ в просмотрщике. Из «ничего
 * выбрано» шаг вперёд даёт первый, назад — последний.
 */
export function hotspotStep(
  count: number,
  current: number | null,
  step: 1 | -1,
): number | null {
  if (!Number.isInteger(count) || count < 1) return null;
  if (current === null || !Number.isInteger(current) || current < 0 || current >= count) {
    return step === 1 ? 0 : count - 1;
  }
  return (current + step + count) % count;
}
