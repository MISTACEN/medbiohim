/**
 * Указатели на дополнительном снимке препарата (п. 29 кампании: «Завершить
 * редактор препаратов»).
 *
 * API указатели дополнительных снимков принимал с самого начала
 * (`PATCH /admin/trainer-cards/:id/images/:imageId`, `hotspots`), но формы для
 * них не было: в редакторе карточки правились только указатели основного
 * снимка. Здесь — чистые правила формы: точка из клика, добавление, правка,
 * удаление и подготовка к сохранению. Сервер (`normalizeHotspots`) молча
 * выбрасывает указатели с пустой подписью, поэтому пустую подпись ловим до
 * отправки и говорим об этом словами.
 *
 * Лимиты — те же, что у сервера (`workers/api/src/routes/trainers/shared.ts`).
 */
export const DRAFT_HOTSPOT_LIMIT = 60;
export const DRAFT_LABEL_LIMIT = 120;
export const DRAFT_STRUCTURE_LIMIT = 80;

const SCALE = 10000;

export type DraftHotspot = { x: number; y: number; label: string; structure: string };
export type DraftRect = { left: number; top: number; width: number; height: number };

function fraction(value: number): number {
  const clamped = Math.min(1, Math.max(0, value));
  return Math.round(clamped * SCALE) / SCALE;
}

/**
 * Клик по снимку → координаты долями. Клик за пределами картинки зажимается в
 * 0–1 (маркер не улетает за снимок), пустой прямоугольник — `null`.
 */
export function pointFromClick(clientX: number, clientY: number, rect: DraftRect): { x: number; y: number } | null {
  if (!rect || !rect.width || !rect.height) return null;
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
  return {
    x: fraction((clientX - rect.left) / rect.width),
    y: fraction((clientY - rect.top) / rect.height),
  };
}

/** Новый указатель в конце списка; сверх лимита список не растёт. */
export function addDraftHotspot(
  list: ReadonlyArray<DraftHotspot>,
  point: { x: number; y: number },
): DraftHotspot[] {
  if (list.length >= DRAFT_HOTSPOT_LIMIT) return [...list];
  return [...list, { x: fraction(point.x), y: fraction(point.y), label: "", structure: "" }];
}

export function updateDraftHotspot(
  list: ReadonlyArray<DraftHotspot>,
  position: number,
  patch: Partial<Pick<DraftHotspot, "label" | "structure">>,
): DraftHotspot[] {
  return list.map((spot, index) => {
    if (index !== position) return spot;
    return {
      ...spot,
      label: patch.label === undefined ? spot.label : String(patch.label).slice(0, DRAFT_LABEL_LIMIT),
      structure: patch.structure === undefined ? spot.structure : String(patch.structure).slice(0, DRAFT_STRUCTURE_LIMIT),
    };
  });
}

export function removeDraftHotspot(list: ReadonlyArray<DraftHotspot>, position: number): DraftHotspot[] {
  return list.filter((_, index) => index !== position);
}

/**
 * Тело для PATCH `{hotspots}`. Все подписи должны быть заполнены: иначе сервер
 * выбросит указатель, а админ об этом не узнает.
 */
export function prepareHotspotsForSave(
  list: ReadonlyArray<DraftHotspot>,
): { hotspots: DraftHotspot[] } | { error: string } {
  if (list.length > DRAFT_HOTSPOT_LIMIT) {
    return { error: `Больше ${DRAFT_HOTSPOT_LIMIT} указателей на снимок не сохраняем` };
  }
  const clean: DraftHotspot[] = [];
  for (let index = 0; index < list.length; index += 1) {
    const spot = list[index];
    const label = String(spot.label ?? "").trim().slice(0, DRAFT_LABEL_LIMIT);
    if (!label) return { error: `У указателя ${index + 1} пустая подпись — заполните или удалите его` };
    const structure = String(spot.structure ?? "").trim().slice(0, DRAFT_STRUCTURE_LIMIT);
    clean.push({ x: fraction(Number(spot.x)), y: fraction(Number(spot.y)), label, structure });
  }
  return { hotspots: clean };
}

/** Список с сервера → черновик формы (координаты числами, пустые поля — строками). */
export function toDraftHotspots(raw: unknown): DraftHotspot[] {
  if (!Array.isArray(raw)) return [];
  const out: DraftHotspot[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const x = Number(row.x);
    const y = Number(row.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    out.push({
      x: fraction(x),
      y: fraction(y),
      label: String(row.label ?? "").slice(0, DRAFT_LABEL_LIMIT),
      structure: String(row.structure ?? "").slice(0, DRAFT_STRUCTURE_LIMIT),
    });
  }
  return out;
}
