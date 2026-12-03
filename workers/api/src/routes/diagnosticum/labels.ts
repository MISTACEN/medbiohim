/**
 * Режим «Подписи (выбор)»: метка на снимке → настоящая подпись из легенды.
 *
 * Легенда электронограммы лежит в `preparation.captions` карточки банка, в
 * формате «буква – текст» (`А – поперечный срез…`) или «номер. текст»
 * (`1. Плазмолемма`). Никаких выдуманных строк: и слоты, и варианты ответа —
 * ровно те подписи, что записаны в карточке.
 *
 * Чистые функции без Hono и Supabase: выбор карточки, разбор легенды, сборка
 * задания и ключ ответа проверяются без сети (`test/diagnosticum-labels.test.js`).
 *
 * Файл отдельный, а не часть `model.ts`: маршрутный файл и модуль задания
 * остаются в архитектурном бюджете (≤400 строк).
 */
import { sample, sealOptions, text } from "./model-base.ts";
import type { AnswerKey, CardRow, Question, QuestionPart } from "./types.ts";

/** Минимум слотов, при котором режим имеет смысл: одну метку угадывают. */
export const LEGEND_MIN_SLOTS = 2;

export type LegendSlot = { key: string; kind: "letter" | "num"; text: string };

/**
 * Служебные строки `captions` у препаратов: «Окраска: гематоксилин, эозин»,
 * «Дополнительный снимок». Настоящей легендой они не являются.
 */
const SERVICE_LINE =
  /^(окраск|окрашен|дополнительн|доп\.|примечан|подпис[ьи]\b|источник\b|масштаб\b)/i;

// «1. », «1) », «1 – », «1 — ».
const NUMBER_LINE = /^(\d{1,2})\s*[.)–—-]\s*(.+)$/u;
// «А – », «А — », «А. », «А) », «Б-  ». Буква — заглавная кириллица или латиница.
const LETTER_LINE = /^([А-ЯЁA-Z])\s*[.)–—-]\s*(.+)$/u;

const cleanCaption = (value: unknown): string =>
  text(value)
    .replace(/\s+/g, " ")
    .replace(/[.;:,]+$/u, "")
    .trim();

/**
 * Разбирает `captions` в слоты легенды. Порядок сохраняется, повторы ключей
 * отбрасываются, служебное и пустое — тоже. Легенда без маркеров (просто
 * список структур) слотов не даёт: для неё режим не строится, показывается
 * только эталон после ответа.
 */
export function parseLegend(captions: unknown): LegendSlot[] {
  if (!Array.isArray(captions)) return [];
  const seen = new Set<string>();
  const slots: LegendSlot[] = [];
  for (const raw of captions) {
    const line = text(raw).replace(/\s+/g, " ").trim();
    if (!line || SERVICE_LINE.test(line)) continue;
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

/** Легенда карточки банка: слоты из `preparation.captions`. */
export function cardLegendSlots(card: CardRow | null | undefined): LegendSlot[] {
  return parseLegend((card?.preparation as { captions?: unknown } | null)?.captions);
}

/** Строки эталона: «А — текст», «1. текст». Ими заполняется explanation. */
export function legendLines(slots: LegendSlot[]): string[] {
  return slots.map((slot) => `${slot.key}${slot.kind === "num" ? "." : " —"} ${slot.text}`);
}

/** Подпись к полю выбора: «Что обозначено буквой А / цифрой 1». */
export function slotTitle(slot: LegendSlot): string {
  return slot.kind === "num"
    ? `Что обозначено цифрой ${slot.key}`
    : `Что обозначено буквой ${slot.key}`;
}

/** Есть ли у карточки изображение, по которому можно спрашивать. */
function hasImage(card: CardRow): boolean {
  const preparation = card?.preparation ?? null;
  return Boolean(
    text(preparation?.imagePath) || text(preparation?.imageUrl) || text(preparation?.imageStatic),
  );
}

/**
 * Карточки, для которых режим доступен: изображение и легенда минимум из двух
 * подписей. Препараты без легенды (у них `captions` служебные) сюда не попадают.
 */
export function labelsCards(cards: CardRow[]): CardRow[] {
  return cards.filter(
    (card) =>
      Boolean(card?.id) && hasImage(card) && cardLegendSlots(card).length >= LEGEND_MIN_SLOTS,
  );
}

/** Доступен ли режим в этом банке — для `modes[].available` в обзоре. */
export function labelsAvailable(cards: CardRow[]): boolean {
  return labelsCards(cards).length > 0;
}

export type LabelsQuestion = {
  question: Question;
  answers: AnswerKey;
  section: string;
  /** Попытки «подписей» отделены от методичек и ЭМ в общей таблице. */
  guideKey: string;
};

/** Уникальные тексты подписей в порядке появления. */
function uniqueTexts(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
}

/**
 * Собирает задание «Подписи (выбор)»: по одному single-choice пункту на слот.
 *
 * Варианты пункта — все настоящие подписи этой же карточки; если их меньше
 * четырёх, добираем реальными подписями других карточек банка (без выдуманных
 * строк). Правильный текст каждого слота остаётся только в ключе на сервере.
 * `null` — в банке нет ни одной карточки с легендой.
 */
export function buildLabelsQuestion(
  cards: CardRow[],
  random: () => number = Math.random,
): LabelsQuestion | null {
  const candidates = labelsCards(cards);
  if (!candidates.length) return null;

  const target = sample(candidates, 1, random)[0];
  const slots = cardLegendSlots(target);
  const ownTexts = uniqueTexts(slots.map((slot) => slot.text));

  // Пул «чужих» подписей: те же легенды других карточек банка.
  const foreignTexts: string[] = [];
  for (const card of cards) {
    if (card === target) continue;
    for (const slot of cardLegendSlots(card)) {
      if (!ownTexts.includes(slot.text)) foreignTexts.push(slot.text);
    }
  }
  const foreignPool = uniqueTexts(foreignTexts);

  const parts: QuestionPart[] = [];
  const answers: AnswerKey["parts"] = {};
  const explanation = legendLines(slots).join("\n");

  for (const slot of slots) {
    // Все тексты этой легенды — обязательные варианты; добор — только реальные
    // подписи из других карточек, поэтому «плазмолемма» не соседствует с
    // придуманной строкой ради четвёртого варианта.
    const labels = [...ownTexts];
    if (labels.length < 4) {
      labels.push(...sample(foreignPool, 4 - labels.length, random));
    }
    const sealed = sealOptions(
      labels.map((label) => ({ label, correct: label === slot.text })),
      random,
    );
    const partId = `label-${slot.key}`;
    parts.push({
      id: partId as QuestionPart["id"],
      kind: "single",
      title: slotTitle(slot),
      options: sealed.options,
    });
    answers[partId] = { correct: sealed.correct, explanation };
  }

  const isEm = String(target.mode_set || "") === "electronogram";
  return {
    question: {
      prompt: "Сопоставь метки на снимке с настоящими подписями.",
      image_card_id: String(target.id),
      parts,
    },
    answers: { parts: answers },
    section: isEm ? "Электронограммы" : "Подписи",
    guideKey: `labels:${String(target.id)}`,
  };
}
