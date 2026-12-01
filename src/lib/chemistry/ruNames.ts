import rawSubstances from "../../../public/content/chem/substances.json" with { type: "json" };

/**
 * Русский словарь веществ: название → SMILES.
 *
 * PubChem ищет по английскому названию, поэтому «уксусная кислота» и «этанол»
 * уходили в сеть и возвращались ни с чем. Здесь локальный словарь кафедры:
 * поиск мгновенный и работает без сети.
 *
 * Нормализация: регистр, ё→е, дефисы и пунктуация → пробел. Точное совпадение
 * ищется по каноническому названию и синонимам; частичное — по началу
 * названия, усечённому по целым словам («ацетилсалициловая» → «...кислота»).
 * Усечение внутри слова намеренно не поддерживается: «этан» не должен
 * находить «этанол».
 */

export type RuSubstance = {
  name: string;
  synonyms: string[];
  smiles: string;
  formula: string;
  /** Раздел программы; в объединённом словаре может отсутствовать. */
  group?: string;
};

export type RuMatchType = "exact" | "partial";

export type RuSubstanceMatch = RuSubstance & {
  matchType: RuMatchType;
  /** Название или синоним, по которому сработало совпадение. */
  matched: string;
};

export const RU_SUBSTANCES = rawSubstances as RuSubstance[];

const WORD_RE = /[a-zа-я0-9]+/g;

/** Регистр, ё→е, пунктуация и дефисы → одиночный пробел. */
export function normalizeRuName(input: string): string {
  if (typeof input !== "string") return "";
  return input
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/g, " ")
    .trim();
}

function tokenize(value: string): string[] {
  return value.match(WORD_RE) ?? [];
}

type IndexedName = {
  substance: RuSubstance;
  matched: string;
  key: string;
  tokens: string[];
};

const INDEXED: IndexedName[] = RU_SUBSTANCES.flatMap((substance) =>
  [substance.name, ...substance.synonyms].map((label) => {
    const key = normalizeRuName(label);
    return { substance, matched: label, key, tokens: tokenize(key) };
  }),
);

const EXACT = new Map<string, IndexedName>();
for (const entry of INDEXED) {
  if (entry.key && !EXACT.has(entry.key)) EXACT.set(entry.key, entry);
}

function toMatch(entry: IndexedName, matchType: RuMatchType): RuSubstanceMatch {
  return { ...entry.substance, matchType, matched: entry.matched };
}

/** Все токены запроса — первые токены названия, по целым словам. */
function isWholeWordPrefix(query: string[], candidate: string[]): boolean {
  if (!query.length || query.length >= candidate.length) return false;
  return query.every((token, index) => candidate[index] === token);
}

/**
 * Ищет вещество по русскому названию.
 * Точное совпадение приоритетнее частичного; при нескольких кандидатах
 * побеждает первый в файле словаря.
 */
export function findRuSubstance(query: string): RuSubstanceMatch | null {
  const normalized = normalizeRuName(query);
  if (!normalized) return null;

  const exact = EXACT.get(normalized);
  if (exact) return toMatch(exact, "exact");

  const tokens = tokenize(normalized);
  if (!tokens.length) return null;

  for (const entry of INDEXED) {
    if (isWholeWordPrefix(tokens, entry.tokens)) return toMatch(entry, "partial");
  }
  return null;
}
