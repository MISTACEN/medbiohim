/**
 * Пак 9, задача 65: объяснение ошибок и недостающих элементов.
 *
 * После проверки студент видит список пропущенных тезисов, но не видит, где
 * именно в эталоне этот тезис раскрыт и что с ним делать. Модуль сопоставляет
 * каждый пропуск с блоком эталона (`## Что это`, `## Механизм`, `## Цифры`…),
 * достаёт оттуда предложение-объяснение, подбирает подходящую ловушку из
 * `traps`, прицепляет источник из методички и даёт одно конкретное действие.
 *
 * Сопоставление — по основе значимых слов (как в rubric), поэтому модуль
 * детерминированный и не требует сети.
 */
import { normalizeOralText } from "./oral-rubric";
import { parseReferenceBlocks, type ReferenceBlock } from "./colloquium-oral-check";

export type ErrorExplanation = {
  /** Пропущенный тезис эталона. */
  point: string;
  /** Блок эталона, где тезис раскрыт, или null. */
  block: string | null;
  /** Фраза эталона, объясняющая тезис. */
  explanation: string;
  /** Типичная ловушка, связанная с тезисом, или null. */
  trap: string | null;
  /** Источник из методички (файл · раздел), если передан. */
  source: string | null;
  /** Что сделать, чтобы закрыть пропуск. */
  advice: string;
};

export type ErrorBreakdown = {
  /** Тезисы, которые уже прозвучали. */
  correct: string[];
  /** Разбор пропусков: тезис → блок → фраза эталона → ловушка → действие. */
  missing: ErrorExplanation[];
  /** Что делать дальше одной фразой. */
  nextStep: string;
};

/** Что делать с пропуском из конкретного блока эталона. */
export const BLOCK_ADVICE: Record<string, string> = {
  "Коротко": "Сначала скажите прямой ответ одним предложением — это то, что спрашивают первым.",
  "Что это": "Дайте определение и границы понятия: что входит, что не входит и где встречается.",
  "Как устроено": "Перечислите компоненты и роль каждого — это каркас ответа.",
  "Механизм": "Проговорите шаги механизма по порядку: действующий фактор → что происходит → результат.",
  "Цифры": "Выпишите величины с единицами и нормы — на коллоквиуме числа спрашивают отдельно.",
  "Зачем это нужно": "Объясните функциональный смысл: что процесс обеспечивает и что ломается при сбое.",
  "Что путают": "Сравните пару понятий из блока «Что путают» и назовите отличие одной фразой.",
  "Ответ": "Перечитайте эталон и перескажите тезис своими словами.",
};

const DEFAULT_ADVICE = "Перечитайте блок эталона и перескажите тезис своими словами.";

function wordKeys(text: string, minLength = 4): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const word of normalizeOralText(text).split(" ")) {
    if (word.length < minLength) continue;
    if (!/^[a-zа-яё]+$/i.test(word)) continue;
    const key = word.length > 5 ? word.slice(0, 5) : word;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

function shareOf(keys: string[], targetKeys: Set<string>): number {
  if (keys.length === 0) return 0;
  let matched = 0;
  for (const key of keys) if (targetKeys.has(key)) matched += 1;
  return matched / keys.length;
}

function sentencesOf(text: string): string[] {
  return String(text ?? "")
    .replace(/^\s*#{1,6}\s+.*$/gm, "")
    .split(/\n+|(?<=[.!?])\s+/u)
    .map((part) => part.replace(/^[\s*\-–—•]+/u, "").replace(/\s+/g, " ").trim())
    .filter((part) => part.length >= 8);
}

function bestBlock(pointKeys: string[], blocks: ReferenceBlock[]): ReferenceBlock | null {
  let best: ReferenceBlock | null = null;
  let bestShare = 0;
  for (const block of blocks) {
    const share = shareOf(pointKeys, new Set(wordKeys(block.title + " " + block.body)));
    if (share > bestShare) {
      best = block;
      bestShare = share;
    }
  }
  // Случайное совпадение одного слова не повод привязывать тезис к блоку.
  return bestShare >= 0.25 ? best : null;
}

function bestSentence(pointKeys: string[], block: ReferenceBlock): string {
  const parts = sentencesOf(block.body);
  if (parts.length === 0) return block.body.trim();
  let best = parts[0];
  let bestScore = 0;
  for (const part of parts) {
    const score = shareOf(pointKeys, new Set(wordKeys(part)));
    if (score > bestScore) {
      best = part;
      bestScore = score;
    }
  }
  return best.replace(/\s+/g, " ").trim();
}

function bestTrap(pointKeys: string[], traps: readonly string[]): string | null {
  const keysByTrap = traps.map((trap) => ({
    text: String(trap ?? "").replace(/\s+/g, " ").trim(),
    keys: new Set(wordKeys(String(trap ?? ""))),
  }));
  // Слова, которые встречаются в каждой ловушке («потенциал действия»), не
  // отличают одну ловушку от другой — совпадением только по ним не привязываем.
  const occurrences = new Map<string, number>();
  for (const entry of keysByTrap) {
    for (const key of entry.keys) occurrences.set(key, (occurrences.get(key) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestScore = 0;
  for (const entry of keysByTrap) {
    if (!entry.text) continue;
    const matched = pointKeys.filter((key) => entry.keys.has(key));
    const specific = matched.filter((key) => (occurrences.get(key) ?? 0) === 1);
    const score = pointKeys.length ? matched.length / pointKeys.length : 0;
    if (matched.length < 2 || specific.length < 1) continue;
    if (score >= 0.4 && score > bestScore) {
      best = entry.text;
      bestScore = score;
    }
  }
  return best;
}

function adviceFor(block: ReferenceBlock | null): string {
  if (!block) return DEFAULT_ADVICE;
  return BLOCK_ADVICE[block.title] ?? DEFAULT_ADVICE;
}

/**
 * Разбор пропусков: что из ответа верно, где в эталоне каждый пропуск и что
 * с ним делать.
 */
export function explainMissedElements(input: {
  reference: string;
  missed: readonly string[];
  hit?: readonly string[];
  traps?: readonly string[];
  source?: string | null;
}): ErrorBreakdown {
  const reference = String(input?.reference ?? "");
  const missed = (input?.missed ?? []).map((point) => String(point ?? "").trim()).filter(Boolean);
  const correct = (input?.hit ?? []).map((point) => String(point ?? "").trim()).filter(Boolean);
  const traps = Array.isArray(input?.traps) ? input.traps : [];
  const source = String(input?.source ?? "").trim() || null;
  const blocks = reference.trim() ? parseReferenceBlocks(reference) : [];

  const missing: ErrorExplanation[] = missed.map((point) => {
    const pointKeys = wordKeys(point);
    const block = bestBlock(pointKeys, blocks);
    const explanation = block ? bestSentence(pointKeys, block) : point;
    const trap = bestTrap(pointKeys, traps);
    const entry: ErrorExplanation = {
      point,
      block: block ? block.title : null,
      explanation,
      trap,
      source: source ?? null,
      advice: adviceFor(block),
    };
    return entry;
  });

  if (missing.length === 0) {
    return {
      correct,
      missing: [],
      nextStep: correct.length > 0
        ? "Пропущенных тезисов нет — перескажите ответ целиком вслух и сверьте числа."
        : "Проверьте ответ: тезисы ещё не отмечены как названные.",
    };
  }

  const first = missing[0];
  const nextStep =
    missing.length === 1
      ? "Закройте один пропуск: «" + first.point + "»" + (first.block ? " (блок «" + first.block + "»)" : "") + "."
      : "Пропусков: " + missing.length + ". Начните с «" + first.point + "»" + (first.block ? " (блок «" + first.block + "»)" : "") + ", затем повторите остальные.";

  return { correct, missing, nextStep };
}
