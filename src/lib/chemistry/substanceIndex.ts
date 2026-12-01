/**
 * Поиск названий веществ в тексте вопроса.
 *
 * Тест показывает названия («глицериновый альдегид», «бутендиовая кислота»),
 * а студент не видит структуру. Словарь `public/content/chem/substances.json`
 * даёт SMILES и брутто-формулу, этот модуль находит названия в произвольном
 * тексте — с падежными формами, но без совпадений внутри других слов.
 *
 * Правила:
 * - сравнение по словам, не по подстрокам: «фенол» не находится в
 *   «нитрофенол» и «фенолфталеин»;
 * - слово из текста сверяется с ключевым по его окончанию, поэтому
 *   «глицеринового альдегида» находится по ключу «глицериновый альдегид»,
 *   а мужское «уксусного» не выдаёт женское «уксусная кислота»;
 * - самое длинное совпадение выигрывает: «глицериновый альдегид» не даёт
 *   ложного «глицерин».
 */
import rawSubstances from "../../../public/content/chem/substances.json" with { type: "json" };

export type SubstanceRecord = {
  name: string;
  synonyms: string[];
  smiles: string;
  formula: string;
  note?: string;
};

export type FoundSubstance = {
  /** Каноническое название из словаря. */
  name: string;
  smiles: string;
  formula: string;
  /** Начало совпадения в исходном тексте (0-based, UTF-16). */
  start: number;
  /** Конец совпадения (не включая символ). */
  end: number;
};

export const SUBSTANCES = rawSubstances as unknown as SubstanceRecord[];

/**
 * Формы слова, которые считаются тем же названием.
 *
 * Ключ задаёт род и часть речи своим окончанием: «уксусная» принимает только
 * женские формы, «уксусный» — только мужские. Иначе «уксусного ангидрида»
 * показывал бы структуру уксусной кислоты.
 */
const FEMININE = ["ая", "ой", "ою", "ую"];
const MASCULINE = ["ый", "ого", "ому", "ым", "ом"];
const MASCULINE_SOFT = ["ий", "его", "ему", "им", "ем"];
const NEUTER = ["ое", "ого", "ому", "ым", "ом"];
const PLURAL = ["ые", "ых", "ым", "ыми"];
const NOUN_HARD = ["", "а", "я", "у", "ю", "ом", "ем", "е", "ы", "и", "ов", "ев", "ам", "ям", "ами", "ями", "ах", "ях"];
const NOUN_A = ["", "а", "ы", "е", "у", "ю", "ой", "ою", "ам", "ям", "ами", "ями", "ах", "ях"];
const NOUN_SOFT = ["ь", "я", "ю", "ем", "е", "и", "ей", "ью"];

type KeyWord = { stem: string; forms: Set<string> };

/** Разбирает слово словаря: «кислоты» → основа «кислот» + разрешённые окончания. */
function parseKeyWord(word: string): KeyWord {
  const adjective =
    (word.endsWith("ая") || word.endsWith("яя")) ? FEMININE
      : word.endsWith("ый") ? MASCULINE
        : word.endsWith("ий") ? MASCULINE_SOFT
          : word.endsWith("ое") || word.endsWith("ее") ? NEUTER
            : word.endsWith("ые") || word.endsWith("ие") ? PLURAL
              : null;
  if (adjective) {
    const ending = word.slice(-2);
    const stem = word.slice(0, -2);
    if (stem.length >= 3) return { stem, forms: new Set([ending, ...adjective]) };
  }
  if (word.endsWith("а") && word.length > 4) {
    return { stem: word.slice(0, -1), forms: new Set(NOUN_A) };
  }
  if (word.endsWith("я") && word.length > 4) {
    return { stem: word.slice(0, -1), forms: new Set(NOUN_SOFT) };
  }
  if (word.endsWith("ь") && word.length > 4) {
    return { stem: word.slice(0, -1), forms: new Set(NOUN_SOFT) };
  }
  if (word.endsWith("о") || word.endsWith("е")) {
    return { stem: word, forms: new Set([""]) };
  }
  return { stem: word, forms: new Set(NOUN_HARD) };
}

/** Нижний регистр + ё→е. Длина строки не меняется, индексы остаются валидны. */
function normalizeLower(text: string): string {
  let out = "";
  for (const char of text) {
    const lower = char.toLowerCase();
    out += lower.length === 1 ? (lower === "ё" ? "е" : lower) : char;
  }
  return out;
}

const WORD_RE = /[a-zа-я0-9]+/g;

type Token = { word: string; start: number; end: number };

function tokenize(normalized: string): Token[] {
  const tokens: Token[] = [];
  for (const match of normalized.matchAll(WORD_RE)) {
    const at = match.index ?? 0;
    tokens.push({ word: match[0], start: at, end: at + match[0].length });
  }
  return tokens;
}

function wordMatches(keyWord: KeyWord, word: string): boolean {
  if (word === keyWord.stem) return true;
  if (!word.startsWith(keyWord.stem)) return false;
  return keyWord.forms.has(word.slice(keyWord.stem.length));
}

/** Между соседними словами названия допустим только пробел или дефис. */
function adjacent(previous: Token, next: Token, text: string): boolean {
  const gap = text.slice(previous.end, next.start);
  return gap.length <= 3 && /^[\s\-‐‑–—]*$/.test(gap);
}

type Pattern = { entry: SubstanceRecord; words: KeyWord[] };

function buildIndex(list: SubstanceRecord[]): Pattern[] {
  const patterns: Pattern[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    for (const label of [entry.name, ...(entry.synonyms || [])]) {
      const words = tokenize(normalizeLower(String(label || ""))).map((token) => parseKeyWord(token.word));
      if (!words.length) continue;
      const key = words.map((word) => word.stem).join(" ");
      if (seen.has(key)) continue;
      seen.add(key);
      patterns.push({ entry, words });
    }
  }
  return patterns;
}

const DEFAULT_INDEX = buildIndex(SUBSTANCES);

/**
 * Конденсированные формулы вроде «CH₃–CH₂–NH₂» ищутся отдельно: это не слова,
 * а строки символов. Ключ — только латиница и цифры, подстрочные индексы
 * приводятся к обычным, поэтому «CH₂=CH–COOH» и «CH2=CH-COOH» — один ключ.
 */
const SUBSCRIPT_DIGITS = "₀₁₂₃₄₅₆₇₈₉";
function formulaKey(value: string): string {
  return String(value || "")
    .split("")
    .map((ch) => {
      const index = SUBSCRIPT_DIGITS.indexOf(ch);
      return index >= 0 ? String(index) : ch;
    })
    .join("")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

const FORMULA_INDEX = new Map<string, SubstanceRecord>();
for (const entry of SUBSTANCES) {
  for (const label of [entry.name, ...(entry.synonyms || [])]) {
    const text = String(label || "");
    if (/[а-яё]/i.test(text) || !/[a-z]/i.test(text)) continue;
    const key = formulaKey(text);
    if (key.length >= 4 && !FORMULA_INDEX.has(key)) FORMULA_INDEX.set(key, entry);
  }
}

type Candidate = { entry: SubstanceRecord; start: number; end: number; words: number };

/**
 * Названия веществ из текста в порядке появления.
 *
 * `substances` нужен тестам и будущим наборам; по умолчанию — курсовая
 * словарная база из `public/content/chem/substances.json`.
 */
export function findSubstances(text: string, substances?: SubstanceRecord[]): FoundSubstance[] {
  if (!text) return [];
  const normalized = normalizeLower(String(text));
  if (!/[a-zа-я0-9]/i.test(normalized)) return [];
  const patterns = substances ? buildIndex(substances) : DEFAULT_INDEX;
  const tokens = tokenize(normalized);
  if (!tokens.length) return [];

  const candidates: Candidate[] = [];
  for (let i = 0; i < tokens.length; i++) {
    for (const pattern of patterns) {
      if (!wordMatches(pattern.words[0], tokens[i].word)) continue;
      let matched = true;
      for (let k = 1; k < pattern.words.length; k++) {
        const token = tokens[i + k];
        if (!token || !wordMatches(pattern.words[k], token.word) || !adjacent(tokens[i + k - 1], token, normalized)) {
          matched = false;
          break;
        }
      }
      if (!matched) continue;
      const last = tokens[i + pattern.words.length - 1];
      candidates.push({ entry: pattern.entry, start: tokens[i].start, end: last.end, words: pattern.words.length });
    }
  }
  // Конденсированные формулы: ищем «CH₂=CH–COOH» как отдельный токен.
  const formulaRe = /[A-Za-z][A-Za-z0-9₀-₉()\[\]=#+\-–—]{3,}/g;
  let formulaMatch: RegExpExecArray | null;
  while ((formulaMatch = formulaRe.exec(text))) {
    const entry = FORMULA_INDEX.get(formulaKey(formulaMatch[0]));
    if (!entry) continue;
    candidates.push({ entry, start: formulaMatch.index, end: formulaMatch.index + formulaMatch[0].length, words: 1 });
  }

  if (!candidates.length) return [];

  // Самое длинное совпадение первым: «глицериновый альдегид» забирает оба
  // слова, и «глицерин» уже не получает свою (короткую) часть текста.
  candidates.sort(
    (a, b) => b.end - b.start - (a.end - a.start) || b.words - a.words || a.start - b.start,
  );

  const taken: Candidate[] = [];
  for (const candidate of candidates) {
    if (taken.some((other) => candidate.start < other.end && other.start < candidate.end)) continue;
    taken.push(candidate);
  }
  taken.sort((a, b) => a.start - b.start);

  return taken.map((candidate) => ({
    name: candidate.entry.name,
    smiles: candidate.entry.smiles,
    formula: candidate.entry.formula,
    start: candidate.start,
    end: candidate.end,
  }));
}

/** Есть ли в тексте хоть одно известное вещество (для дешёвой проверки). */
export function hasSubstances(text: string): boolean {
  return findSubstances(text).length > 0;
}
