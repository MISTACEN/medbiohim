/**
 * Легенда «метка — подпись» для режима «Подписи (выбор)».
 *
 * Источник — `preparation.captions` карточки: строки «А – текст», «Б-  текст»,
 * «1. текст», «2) текст». Служебные строки («Окраска: …», «Дополнительный
 * снимок») и легенды без маркеров (просто список структур) слотов не дают:
 * для них режим не строится, показывается только эталон после ответа.
 *
 * Модуль зеркалит серверный `workers/api/src/routes/diagnosticum/labels.ts`:
 * сервер собирает задание, клиент рисует те же слоты и проверяет выбор.
 */
export const LEGEND_MIN_SLOTS = 2;

export type LegendSlot = { key: string; kind: "letter" | "num"; text: string };

const SERVICE_LINE =
  /^(окраск|окрашен|дополнительн|доп\.|примечан|подпис[ьи]\b|источник\b|масштаб\b)/i;

// «1. », «1) », «1 – », «1 — ».
const NUMBER_LINE = /^(\d{1,2})\s*[.)–—-]\s*(.+)$/u;
// «А – », «А — », «А. », «А) », «Б-  ». Буква — заглавная кириллица или латиница.
const LETTER_LINE = /^([А-ЯЁA-Z])\s*[.)–—-]\s*(.+)$/u;

const cleanCaption = (value: string): string =>
  value
    .replace(/\s+/g, " ")
    .replace(/[.;:,]+$/u, "")
    .trim();

/**
 * Строки подписей без служебного шума — для блока «Подписи (эталон)».
 * Нужна и там, где легенда без маркеров (просто список структур): метки
 * распарсить нельзя, но показать препарат после ответа всё равно надо.
 */
export function visibleCaptionLines(captions: unknown): string[] {
  if (!Array.isArray(captions)) return [];
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const raw of captions) {
    const line = String(raw ?? "").replace(/\s+/g, " ").trim();
    if (!line || SERVICE_LINE.test(line) || seen.has(line)) continue;
    seen.add(line);
    lines.push(line);
  }
  return lines;
}

/** Слоты легенды в порядке строк; служебное, пустое и повторы ключей — мимо. */
export function parseLegend(captions: unknown): LegendSlot[] {
  const seen = new Set<string>();
  const slots: LegendSlot[] = [];
  for (const line of visibleCaptionLines(captions)) {
    const numeric = NUMBER_LINE.exec(line);
    const match = numeric ?? LETTER_LINE.exec(line);
    if (!match) continue;
    const key = match[1];
    const value = cleanCaption(match[2]);
    if (!value || seen.has(key)) continue;
    seen.add(key);
    slots.push({ key, kind: numeric ? "num" : "letter", text: value });
  }
  return slots;
}

/** Подпись к полю выбора: «Что обозначено буквой А / цифрой 1». */
export function slotTitle(slot: LegendSlot): string {
  return slot.kind === "num"
    ? `Что обозначено цифрой ${slot.key}`
    : `Что обозначено буквой ${slot.key}`;
}

/** Строка ответа в формате ручного режима: «А — текст», «1. текст». */
export function slotAnswerLine(slot: LegendSlot, value: string): string {
  return `${slot.key}${slot.kind === "num" ? "." : " —"} ${value}`;
}

/** Строки эталона — тот же формат, что показывает блок «Подписи (эталон)». */
export function legendLines(slots: LegendSlot[]): string[] {
  return slots.map((slot) => slotAnswerLine(slot, slot.text));
}

/** Разбирает отправленный ответ обратно в «метка → текст». */
export function parseLabelAnswer(answer: string | null | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  for (const raw of String(answer ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const numeric = NUMBER_LINE.exec(line);
    const match = numeric ?? LETTER_LINE.exec(line);
    if (!match) continue;
    result[match[1]] = cleanCaption(match[2]);
  }
  return result;
}

const normalize = (value: string): string =>
  value
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^а-яa-z0-9]+/gu, " ")
    .trim();

/** Верно ли сопоставлена метка: сравнение без регистра, «ё» и пунктуации. */
export function slotCorrect(slot: LegendSlot, chosen: string): boolean {
  return Boolean(chosen) && normalize(slot.text) === normalize(chosen);
}
