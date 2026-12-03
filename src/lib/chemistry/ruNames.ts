import rawSubstances from "../../../public/content/chem/substances.json" with { type: "json" };

/**
 * Русский словарь веществ: название → SMILES.
 *
 * PubChem ищет по английскому названию, поэтому «уксусная кислота» и «этанол»
 * уходили в сеть и возвращались ни с чем. Здесь локальный словарь кафедры:
 * поиск мгновенный и работает без сети.
 *
 * Нормализация: регистр, ё→е, латинские двойники → кириллица, дефисы и
 * пунктуация → пробел. Точное совпадение ищется по каноническому названию и
 * синонимам; частичное — по началу названия, усечённому по целым словам
 * («ацетилсалициловая» → «...кислота»). Усечение внутри слова намеренно не
 * поддерживается: «этан» не должен находить «этанол», а «бензол» —
 * «бензойную кислоту».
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

/**
 * Латинские буквы, которые выглядят как кириллические и попадают в запрос при
 * переключении раскладки: «этaнол» с латинской «a» должен находить «этанол».
 * Таблица применяется уже после нижнего регистра, поэтому хватает строчных.
 */
const LATIN_TO_CYRILLIC: Readonly<Record<string, string>> = {
  a: "а",
  c: "с",
  e: "е",
  h: "н",
  k: "к",
  m: "м",
  o: "о",
  p: "р",
  t: "т",
  x: "х",
  y: "у",
};

const WORD_RE = /[a-zа-я0-9]+/g;

/**
 * Регистр, ё→е, латиница→кириллица, пунктуация и дефисы → одиночный пробел.
 * NFKC обязателен: «ё», набранная на macOS, часто приходит как «е + U+0308»,
 * и без композиции диакритика уходит в пунктуацию, разрывая слово на два.
 */
export function normalizeRuName(input: string): string {
  if (typeof input !== "string") return "";
  return input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[a-z]/g, (letter) => LATIN_TO_CYRILLIC[letter] ?? letter)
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

/**
 * Все токены запроса — первые токены названия, по целым словам.
 * Запрос обязан быть короче: совпадение с целым названием — это exact,
 * а не частичный поиск.
 */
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
