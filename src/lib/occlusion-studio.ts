/**
 * Логика студии «Схемы и маски» (image occlusion для подготовки к зачёту).
 *
 * Чистые функции без DOM и сети: добавление/удаление прямоугольников закрытия
 * в долях 0..1 и демо-схема рефлекторной дуги. Рендер — OcclusionEditor (У-805).
 */
import type { OcclusionRect } from "./image-occlusion";

export const OCCLUSION_STUDIO_LIMIT = 60;

const round4 = (n: number): number => Math.round(n * 10000) / 10000;

/** Добавляет маску, центр которой — точка клика (доли 0..1), не выходя за края снимка. */
export function addMaskAtPoint(
  rects: readonly OcclusionRect[],
  nx: number,
  ny: number,
  w = 0.18,
  h = 0.065,
): OcclusionRect[] {
  const list = [...(rects ?? [])];
  if (list.length >= OCCLUSION_STUDIO_LIMIT || !Number.isFinite(nx) || !Number.isFinite(ny)) return list;
  const cw = Math.min(1, Math.max(0.03, w));
  const ch = Math.min(1, Math.max(0.02, h));
  const x = Math.min(1 - cw, Math.max(0, nx - cw / 2));
  const y = Math.min(1 - ch, Math.max(0, ny - ch / 2));
  return [
    ...list,
    { id: `mask-${list.length}-${round4(nx)}-${round4(ny)}`, x: round4(x), y: round4(y), w: cw, h: ch, kind: "mask" },
  ];
}

export function removeMaskAt(rects: readonly OcclusionRect[], index: number): OcclusionRect[] {
  const list = [...(rects ?? [])];
  if (index < 0 || index >= list.length) return list;
  return list.filter((_, i) => i !== index);
}

/**
 * Демо-схема рефлекторной дуги: на SVG — только блоки и стрелки, подписи лежат
 * в kind="label" и поэтому появляются/исчезают кнопкой «Показать / Скрыть».
 */
export const DEMO_OCCLUSION_LABELS: OcclusionRect[] = [
  { id: "l1", x: 0.06, y: 0.41, w: 0.17, h: 0.12, kind: "label", label: "Рецептор" },
  { id: "l2", x: 0.29, y: 0.41, w: 0.17, h: 0.12, kind: "label", label: "Афферент" },
  { id: "l3", x: 0.52, y: 0.41, w: 0.16, h: 0.12, kind: "label", label: "ЦНС" },
  { id: "l4", x: 0.76, y: 0.41, w: 0.18, h: 0.12, kind: "label", label: "Эффектор" },
];

export const DEMO_OCCLUSION_RECTS: OcclusionRect[] = DEMO_OCCLUSION_LABELS.map((label, index) => ({
  id: `m${index + 1}`,
  x: Number(label.x) - 0.01,
  y: Number(label.y) - 0.015,
  w: Number(label.w) + 0.02,
  h: Number(label.h) + 0.03,
  kind: "mask",
}));

export function demoOcclusionImageUrl(): string {
  // Цвета — именованные CSS-краски: data-URL-картинка не видит токены темы,
  // а hex-литералы в src под запретом (дизайн-контракт У-172).
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 480" width="800" height="480">` +
    `<rect width="800" height="480" fill="white"/>` +
    `<text x="400" y="62" text-anchor="middle" font-family="sans-serif" font-size="26" fill="darkslategray">Рефлекторная дуга — назовите звенья по порядку</text>` +
    `<rect x="40" y="182" width="150" height="96" rx="18" fill="lavender" stroke="slateblue" stroke-width="4"/>` +
    `<rect x="230" y="182" width="150" height="96" rx="18" fill="honeydew" stroke="seagreen" stroke-width="4"/>` +
    `<rect x="412" y="182" width="140" height="96" rx="18" fill="lemonchiffon" stroke="darkgoldenrod" stroke-width="4"/>` +
    `<rect x="606" y="182" width="154" height="96" rx="18" fill="lavenderblush" stroke="deeppink" stroke-width="4"/>` +
    `<path d="M192 230 H226 M382 230 H408 M554 230 H602" stroke="darkslategray" stroke-width="6"/>` +
    `<path d="M218 216 L230 230 L218 244 M398 216 L410 230 L398 244 M594 216 L606 230 L594 244" fill="none" stroke="darkslategray" stroke-width="5"/>` +
    `<path d="M478 278 V350 H282 V282" fill="none" stroke="slategray" stroke-width="4" stroke-dasharray="10 8"/>` +
    `<text x="380" y="384" text-anchor="middle" font-family="sans-serif" font-size="18" fill="slategray">Обратная связь / тормозной контур</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
