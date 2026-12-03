/**
 * Проверка ответов карточки «Лейкоцитарная формула» и детерминированный
 * генератор её данных.
 *
 * Вынесено из компонента, чтобы он укладывался в архитектурный бюджет и чтобы
 * правила сравнения текста/чисел проверялись отдельно от разметки.
 */
import type {
  CellInfo,
  CellKey,
  CoverageMode,
  Norm,
  SourceMode,
  VisualMode,
} from "./LeukocyteDifferentialTrainer";

function normalizeText(value: string) {
  return value
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/й/g, "и")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compactText(value: string) {
  return normalizeText(value).replace(/\s+/g, "");
}

function levenshtein(a: string, b: string) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = previous[0];
    previous[0] = i;

    for (let j = 1; j <= b.length; j += 1) {
      const saved = previous[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        diagonal + cost,
      );
      diagonal = saved;
    }
  }
  return previous[b.length];
}

/**
 * Учебная проверка текста:
 * - не учитывает регистр, ё/е, й/и, пробелы и дефисы;
 * - принимает обычные грамматические окончания («базофил» / «базофилы»);
 * - допускает небольшую опечатку в длинном термине.
 *
 * Смысл ответа не подменяется: числовые значения проверяются отдельно.
 */
export function textMatchesTerm(input: string, terms: string[]) {
  const value = compactText(input);
  if (!value) return false;

  return terms.some((term) => {
    const target = compactText(term);
    if (!target) return false;
    if (value.includes(target) || target.includes(value)) return true;

    const distance = levenshtein(value, target);
    const limit = target.length >= 9 ? 2 : 1;
    return distance <= limit;
  });
}

export function cellMatches(input: string, cell: CellInfo) {
  const aliases: Record<CellKey, string[]> = {
    neutrophils: ["нейтрофил", "нейтрофилы"],
    lymphocytes: ["лимфоцит", "лимфоциты"],
    monocytes: ["моноцит", "моноциты"],
    eosinophils: ["эозинофил", "эозинофилы"],
    basophils: ["базофил", "базофилы"],
  };

  return textMatchesTerm(input, [cell.name, ...(aliases[cell.key] || [])]);
}

function numbers(value: string): number[] {
  return (value.match(/\d+(?:[.,]\d+)?/g) || []).map((x) => Number(x.replace(",", ".")));
}

function closeNumber(a: number, b: number, tolerance = 0.15) {
  return Math.abs(a - b) <= tolerance;
}

export function normMatches(input: string, norm: Norm) {
  const nums = numbers(input);
  if (norm.approximate) return nums.length >= 1 && closeNumber(nums[0], norm.min, 1);
  return nums.length >= 2 && closeNumber(nums[0], norm.min, 0.2) && closeNumber(nums[1], norm.max, 0.2);
}

export function resultMatches(input: string, expected: number) {
  const nums = numbers(input);
  return nums.length >= 1 && closeNumber(nums[0], expected, 0.15);
}

export function resultLabel(value: number) {
  return String(value).replace(".", ",") + "%";
}

export function randomBetween(min: number, max: number, random: () => number) {
  return min + random() * (max - min);
}

/**
 * Детерминированный генератор для карточки раунда.
 *
 * Раньше `Math.random()` вызывался заново при каждом пересоздании карточки, и
 * любой повторный монтаж/перерисовка подменяли препарат прямо под руками:
 * студент заполнял поля одной карточки, а проверялся против другой (B-126).
 * Теперь раунд и стартовое смещение дают один и тот же набор данных.
 */
export function caseRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function caseSeed(
  round: number,
  startCellOffset: number,
  sourceMode: SourceMode,
  visualMode: VisualMode,
  coverageMode: CoverageMode,
): number {
  let hash = (2166136261 ^ Math.imul(round + 1, 16777619)) >>> 0;
  for (const ch of `${startCellOffset}:${sourceMode}:${visualMode}:${coverageMode}`) {
    hash ^= ch.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
