/**
 * Ф3-02: чистая валидация точек подписей на снимке.
 *
 * Координаты приходят из браузера (клик и перетаскивание), поэтому им нельзя
 * доверять: NaN, пиксели вместо долей и «−0.01» должны отсекаться здесь, до
 * записи в `caption_points`. Constraint в БД повторяет те же границы.
 *
 * Держим правила отдельным модулем без Hono и Supabase: так они проверяются
 * юнит-тестами и не растят маршрутный файл сверх архитектурного бюджета.
 */
export const CAPTION_POINT_LIMIT = 40;
export const CAPTION_TEXT_LIMIT = 200;
/** Ключ карточки: trainer_feed_cards.id («feed-prep-…») или uuid доп. снимка. */
export const CARD_KEY_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

export type CaptionPointInput = { caption_text: string; x: number; y: number };
export type CaptionPointParse = { points: CaptionPointInput[] } | { error: string };

/** numeric(6,5): пять знаков после запятой — точнее клика всё равно нет. */
const COORDINATE_SCALE = 100_000;

/**
 * Доля 0–1. Принимаем число и числовую строку (PostgREST и формы отдают и то,
 * и другое), запятую как десятичный разделитель — только для строк.
 */
function coordinate(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  const numeric = typeof value === "number" ? value : Number(value.replace(",", "."));
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 1) return null;
  return Math.round(numeric * COORDINATE_SCALE) / COORDINATE_SCALE;
}

/**
 * Тело PUT: либо массив точек, либо `{points: [...]}`. Текст обрезаем по краям,
 * но внутренние пробелы не схлопываем — в названиях препаратов они значат.
 */
export function normalizeCaptionPoints(input: unknown): CaptionPointParse {
  const raw = Array.isArray(input)
    ? input
    : input && typeof input === "object"
      ? (input as { points?: unknown }).points
      : undefined;
  if (!Array.isArray(raw)) return { error: "Список подписей — это массив точек" };
  if (raw.length > CAPTION_POINT_LIMIT) {
    return { error: `Больше ${CAPTION_POINT_LIMIT} подписей на один снимок не сохраняем` };
  }

  const points: CaptionPointInput[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { error: "Подпись — это объект {caption_text, x, y}" };
    }
    const record = item as Record<string, unknown>;
    const captionText = String(record.caption_text ?? "").trim();
    if (!captionText) return { error: "У подписи пустой текст" };
    if (captionText.length > CAPTION_TEXT_LIMIT) {
      return { error: `Текст подписи длиннее ${CAPTION_TEXT_LIMIT} символов` };
    }
    const x = coordinate(record.x);
    const y = coordinate(record.y);
    if (x === null || y === null) {
      return { error: "Координаты — числа от 0 до 1 (доли ширины и высоты снимка)" };
    }
    // Уникальность (card_key, caption_text) в БД: дубль в теле — ошибка клиента.
    if (seen.has(captionText)) return { error: `Подпись «${captionText}» указана дважды` };
    seen.add(captionText);
    points.push({ caption_text: captionText, x, y });
  }
  return { points };
}
