/**
 * Валидатор химических формул для импорта банков (У-751).
 *
 * Чистые функции без побочных эффектов: разбор токена-формулы, поиск
 * кириллических омоглифов (Н/О/С/Р/…), незакрытых скобок, нераспарсенных
 * формул, нулевой массы и предупреждение по валентности.
 *
 * Переиспользует:
 * - `parseFormula` из `./balance.ts` — единственный парсер состава в проекте;
 * - `molarMass` из `workers/api/src/lib/chem-formula.ts` — считает массу по
 *   таблице `MASSES` (сама таблица не экспортируется, поэтому берём функцию).
 *
 * Никакие существующие файлы химии не меняются.
 */
import { parseFormula } from "./balance.ts";
import { molarMass } from "../../../workers/api/src/lib/chem-formula.ts";

export type FormulaIssueType = "homoglyph" | "unparsed" | "bracket" | "zero-mass" | "valence";
export type FormulaSeverity = "error" | "warning";

export type FormulaIssue = {
  type: FormulaIssueType;
  severity: FormulaSeverity;
  message: string;
};

export type HomoglyphHit = {
  /** Символ из исходной строки (кириллица). */
  char: string;
  /** Похожая латинская буква. */
  replacement: string;
  /** Позиция в исходном токене (0-based). */
  index: number;
};

export type FormulaCheckResult = {
  /** Исходный токен, как встретился в банке. */
  input: string;
  /** Токен после подстановки подстрочных/надстрочных цифр и омоглифов. */
  normalized: string;
  /** true — ошибок (severity=error) нет; предупреждения не снимают ok. */
  ok: boolean;
  issues: FormulaIssue[];
  elements: Record<string, number> | null;
  charge: number;
  mass: number | null;
};

/** Кириллические буквы, неотличимые (или почти) от латинских в формулах. */
export const CYRILLIC_HOMOGLYPHS: Record<string, string> = {
  А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", Х: "X", У: "Y",
  І: "I", Ј: "J", Ѕ: "S",
  а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", і: "i", ј: "j", ѕ: "s",
};

const SUBSCRIPT_DIGITS: Record<string, string> = {
  "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4",
  "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9",
};

const SUPERSCRIPT_CHARS: Record<string, string> = {
  "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4",
  "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9",
  "⁺": "+", "⁻": "-",
};

/** Все 118 символов элементов — чтобы объяснить, какой символ не элемент. */
const ELEMENTS = new Set([
  "H", "He", "Li", "Be", "B", "C", "N", "O", "F", "Ne",
  "Na", "Mg", "Al", "Si", "P", "S", "Cl", "Ar", "K", "Ca",
  "Sc", "Ti", "V", "Cr", "Mn", "Fe", "Co", "Ni", "Cu", "Zn",
  "Ga", "Ge", "As", "Se", "Br", "Kr", "Rb", "Sr", "Y", "Zr",
  "Nb", "Mo", "Tc", "Ru", "Rh", "Pd", "Ag", "Cd", "In", "Sn",
  "Sb", "Te", "I", "Xe", "Cs", "Ba", "La", "Ce", "Pr", "Nd",
  "Pm", "Sm", "Eu", "Gd", "Tb", "Dy", "Ho", "Er", "Tm", "Yb",
  "Lu", "Hf", "Ta", "W", "Re", "Os", "Ir", "Pt", "Au", "Hg",
  "Tl", "Pb", "Bi", "Po", "At", "Rn", "Fr", "Ra", "Ac", "Th",
  "Pa", "U", "Np", "Pu", "Am", "Cm", "Bk", "Cf", "Es", "Fm",
  "Md", "No", "Lr", "Rf", "Db", "Sg", "Bh", "Hs", "Mt", "Ds",
  "Rg", "Cn", "Nh", "Fl", "Mc", "Lv", "Ts", "Og",
]);

/**
 * Постоянные валентности (только элементы с однозначной валентностью в
 * обычных неорганических/органических формулах). Элементы с переменной
 * валентностью (Fe, Cu, Mn, Cr, S(4/6), N(5)…) в проверку не попадают:
 * для них parity-правило может дать ложное предупреждение.
 */
const FIXED_VALENCE: Record<string, number> = {
  H: 1, F: 1, Cl: 1, Br: 1, I: 1,
  Li: 1, Na: 1, K: 1, Rb: 1, Cs: 1, Ag: 1,
  Be: 2, Mg: 2, Ca: 2, Sr: 2, Ba: 2, Zn: 2, Cd: 2, Hg: 2,
  O: 2, S: 2, Se: 2, Te: 2,
  B: 3, Al: 3, N: 3, P: 3, Sc: 3, Y: 3, La: 3,
  C: 4, Si: 4, Ti: 4, Zr: 4,
};

type NormalizedToken = {
  normalized: string;
  homoglyphs: HomoglyphHit[];
  /** Надстрочные цифры (заряд иона), как они шли в исходном токене. */
  superDigits: string;
  /** Надстрочный знак заряда, если был. */
  superSign: "" | "+" | "-";
  /** Индексы в `normalized`, пришедшие из надстрочных символов. */
  superIndices: number[];
};

/**
 * Убирает «лишние» скобки, прилипшие из прозы: «(CH₃» → «CH₃»,
 * «(CH₃CO)₂O)» → «(CH₃CO)₂O». Уравновешенные группы не трогает.
 */
export function trimProseBrackets(raw: string): string {
  let text = raw;
  for (;;) {
    const before = text;
    if (text.startsWith("(") && countChar(text, "(") > countChar(text, ")")) text = text.slice(1);
    if (text.startsWith("[") && countChar(text, "[") > countChar(text, "]")) text = text.slice(1);
    if (text.endsWith(")") && countChar(text, ")") > countChar(text, "(")) text = text.slice(0, -1);
    if (text.endsWith("]") && countChar(text, "]") > countChar(text, "[")) text = text.slice(0, -1);
    if (text === before) return text;
  }
}

function countChar(text: string, ch: string): number {
  let total = 0;
  for (const current of text) if (current === ch) total += 1;
  return total;
}

/**
 * Убирает структурные связи-чёрточки между группами: «CH₃–CH₂–CH₃» →
 * «CH₃CH₂CH₃», «(CH₃CO)₂O» не меняется. Знак заряда в конце токена и
 * заряд перед «]» (как в «[SO4 2-]») сохраняются.
 */
export function stripStructuralBonds(raw: string): string {
  let out = "";
  let squareDepth = 0;
  let parenDepth = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === "[") squareDepth += 1;
    if (ch === "]") squareDepth = Math.max(0, squareDepth - 1);
    if (ch === "(") parenDepth += 1;
    if (ch === ")") parenDepth = Math.max(0, parenDepth - 1);
    if (ch === "=" || ch === "≡") continue; // кратная связь в структурной записи
    if (ch === "-" || ch === "–") {
      const next = raw[i + 1];
      // Заряд: в конце токена или перед «]» после цифры/пробела («[SO4 2-]»).
      if (next === undefined) {
        out += ch === "–" ? "-" : ch;
        continue;
      }
      // Незакрытая скобка прозы после «CH2-)» — знак сохраняем,
      // а внутри уравновешенной группы «(-CH2-)» это висящая связь.
      if (next === ")" && parenDepth === 0 && /^\)[0-9]*$/.test(raw.slice(i + 1))) {
        out += "-";
        continue;
      }
      if (squareDepth > 0 && /^\s?[0-9]*\]/.test(raw.slice(i + 1)) && /[\d ]$/.test(out)) {
        out += "-";
        continue;
      }
      continue; // связь между группами — выбрасываем
    }
    out += ch;
  }
  return out;
}

/** Заменяет подстрочные/надстрочные символы и кириллические омоглифы. */
export function normalizeFormulaToken(raw: string): NormalizedToken {
  const chars: string[] = [];
  const homoglyphs: HomoglyphHit[] = [];
  const superIndices: number[] = [];
  let superDigits = "";
  let superSign: "" | "+" | "-" = "";

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (SUBSCRIPT_DIGITS[ch] != null) {
      chars.push(SUBSCRIPT_DIGITS[ch]);
      continue;
    }
    if (SUPERSCRIPT_CHARS[ch] != null) {
      const mapped = SUPERSCRIPT_CHARS[ch];
      superIndices.push(chars.length);
      if (mapped === "+" || mapped === "-") superSign = mapped;
      else superDigits += mapped;
      chars.push(mapped);
      continue;
    }
    if (CYRILLIC_HOMOGLYPHS[ch] != null) {
      homoglyphs.push({ char: ch, replacement: CYRILLIC_HOMOGLYPHS[ch], index: i });
      chars.push(CYRILLIC_HOMOGLYPHS[ch]);
      continue;
    }
    if (ch === "−") {
      chars.push("-");
      continue;
    }
    chars.push(ch);
  }

  return { normalized: chars.join(""), homoglyphs, superDigits, superSign, superIndices };
}

/** Баланс круглых и квадратных скобок. */
export function checkBrackets(text: string): { ok: boolean; message?: string } {
  const stack: string[] = [];
  const pairs: Record<string, string> = { ")": "(", "]": "[" };
  for (const ch of text) {
    if (ch === "(" || ch === "[") {
      stack.push(ch);
    } else if (ch === ")" || ch === "]") {
      const expected = pairs[ch];
      if (stack.length === 0) return { ok: false, message: `лишняя закрывающая скобка «${ch}»` };
      const top = stack.pop();
      if (top !== expected) return { ok: false, message: `несогласованная скобка «${ch}» после «${top}»` };
    }
  }
  if (stack.length > 0) return { ok: false, message: `не закрыта скобка «${stack[stack.length - 1]}»` };
  return { ok: true };
}

/**
 * Приводит токен к виду, который понимает `parseFormula` из balance.ts:
 * голый ион (`Na+`, `SO₄²⁻`, `NO₃⁻`) переписывается в квадратные скобки.
 */
function toParseableForm(token: NormalizedToken): string {
  const norm = token.normalized;
  const last = norm.slice(-1);
  if (norm.startsWith("[") && norm.endsWith("]") && /[+\-]\]$/.test(norm)) return norm;
  if (last !== "+" && last !== "-") return convertGroupBrackets(norm);

  const sign = last;
  const core = norm.slice(0, -1);
  let body = core;
  let magnitude = "1";

  if (token.superIndices.length > 0) {
    // Надстрочная запись однозначна: цифры заряда — те, что были надстрочными.
    const drop = new Set<number>(token.superIndices);
    body = [...norm].filter((_, index) => !drop.has(index)).join("");
    if (body.endsWith(sign)) body = body.slice(0, -1);
    magnitude = token.superDigits || "1";
  } else {
    // Плоская запись: цифры перед знаком — заряд только у одноэлементного остатка
    // (та же эвристика, что в parseFormulaStrict: «Fe3+» vs «MnO4-»).
    const digits = core.match(/(\d+)$/);
    if (digits) {
      const without = core.slice(0, core.length - digits[1].length);
      const probe = without ? parseFormula(without) : null;
      if (probe && Object.keys(probe.elements).length === 1) {
        body = without;
        magnitude = digits[1];
      }
    }
  }

  if (!body) return norm;
  const bodyParsed = parseFormula(body);
  const singleElement = bodyParsed != null && Object.keys(bodyParsed.elements).length === 1;
  const chargePart = magnitude === "1" ? "" : singleElement ? magnitude : ` ${magnitude}`;
  return `[${convertGroupBrackets(body)}${chargePart}${sign}]`;
}

/** Квадратные скобки-группы (не заряд) parseFormula не понимает — меняем на круглые. */
function convertGroupBrackets(text: string): string {
  if (!text.includes("[") && !text.includes("]")) return text;
  return text.replaceAll("[", "(").replaceAll("]", ")");
}

/** Жадная сегментация букв на символы элементов: находит первый неизвестный. */
export function findUnknownElement(text: string): string | null {
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch >= "A" && ch <= "Z") {
      const two = text.slice(i, i + 2);
      if (two.length === 2 && /^[A-Z][a-z]$/.test(two) && ELEMENTS.has(two)) {
        i += 2;
        continue;
      }
      if (ELEMENTS.has(ch)) {
        i += 1;
        continue;
      }
      return ch;
    }
    if (ch >= "a" && ch <= "z") return ch;
    i += 1;
  }
  return null;
}

function isSegmentable(text: string): boolean {
  return findUnknownElement(text.replace(/[0-9()\[\]+\-\s]/g, "")) == null;
}

/** Римские цифры (I, II, III, IV, X…), в т. ч. в скобках, — не формулы. */
function isRomanNumeral(text: string): boolean {
  return /^[IVX]+$/.test(text) || /^\([IVX]+\)$/.test(text);
}

/** Сокращения-не-формулы, которые иначе разбираются как элемент + индекс. */
const NOT_FORMULAS = new Set(["SN", "SN1", "SN2", "(SN)", "(SN1)", "(SN2)"]);

type CandidateDecision = {
  candidate: boolean;
  normalized: NormalizedToken;
  parseable: string;
};

/**
 * Решает, считать ли токен формулой. Возвращает null для обычных слов,
 * сокращений и римских цифр, чтобы не шуметь на тексте банков.
 */
function decideCandidate(rawToken: string): CandidateDecision | null {
  const raw = trimProseBrackets(rawToken);
  if (raw.length < 2 || raw.length > 48) return null;
  if (NOT_FORMULAS.has(raw)) return null;
  // ПМР-интегралы вида «(3H)», «(2H+2H)» — не формулы (У-751b, pack-67).
  if (/^\(\d+H(\+\d+H)?\)$/.test(raw)) return null;
  // Идентификаторы и диапазоны вида «II-52», «B34-7» — не формулы.
  if (/[0-9][-–][0-9]/.test(raw)) return null;
  // Надстрочная цифра в начале — изотопная метка (⁷O), не брутто-формула.
  if (/^[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/.test(raw)) return null;
  const token = normalizeFormulaToken(stripStructuralBonds(raw));
  const norm = token.normalized;

  if (!/[A-Za-z]/.test(norm)) return null;
  // Осталась настоящая кириллица (не омоглиф) — это слово, а не формула.
  if (/[^\x00-\x7F]/.test(norm)) return null;
  if (!/^[A-Za-z0-9()[\]+\-]+$/.test(norm)) return null;
  if (isRomanNumeral(norm)) return null;
  if (NOT_FORMULAS.has(norm)) return null;

  const hasDigit = /[0-9]/.test(norm);
  const originalHasCyrillic = /[А-Яа-яЁё]/.test(raw);
  const originalHasLatin = /[A-Za-z]/.test(raw);

  // Чисто кириллический токен без цифр («Не» → «He», «РНК» → «PHK»,
  // «СССР» → «CCCP») слишком неоднозначен: пропускаем, чтобы не ловить
  // русские слова и аббревиатуры. Кириллическая формула с индексом
  // («Н2О», «СН3СООН») или смешанная запись («НCl») при этом ловится.
  if (token.homoglyphs.length > 0 && originalHasCyrillic && !originalHasLatin && !hasDigit) {
    return null;
  }

  const parseable = toParseableForm(token);
  const parsed = parseFormula(parseable);
  if (parsed) {
    return { candidate: true, normalized: token, parseable };
  }

  // Не разобралось: кандидат только если есть цифры, токен начинается с
  // заглавной буквы/скобки и все буквы разбиваются на символы элементов
  // (отсекает «COVID19», аббревиатуры и слова).
  if (!hasDigit) return null;
  if (!/^[A-Z([]/.test(norm)) return null;
  if (!isSegmentable(norm)) return null;
  return { candidate: true, normalized: token, parseable };
}

/**
 * Проверка одной формулы.
 *
 * Типы ошибок: homoglyph, bracket, unparsed, zero-mass.
 * Предупреждение: valence (нечётная сумма валентностей с учётом заряда).
 */
export function checkFormula(rawToken: string): FormulaCheckResult {
  const raw = trimProseBrackets(rawToken.trim());
  const token = normalizeFormulaToken(stripStructuralBonds(raw));
  const issues: FormulaIssue[] = [];

  if (token.homoglyphs.length > 0) {
    const chars = [...new Set(token.homoglyphs.map((hit) => hit.char))].join(", ");
    issues.push({
      type: "homoglyph",
      severity: "error",
      message: `кириллические омоглифы (${chars}) в формуле; латиницей: «${token.normalized}»`,
    });
  }

  const brackets = checkBrackets(token.normalized);
  if (!brackets.ok) {
    issues.push({ type: "bracket", severity: "error", message: `${brackets.message} в «${token.normalized}»` });
  }

  let elements: Record<string, number> | null = null;
  let charge = 0;
  let mass: number | null = null;
  const parseable = toParseableForm(token);
  const parsed = parseFormula(parseable);

  if (!parsed) {
    if (brackets.ok) {
      const unknown = findUnknownElement(token.normalized);
      const detail = unknown ? `неизвестный символ/элемент «${unknown}»` : "не разбирается парсером parseFormula";
      issues.push({ type: "unparsed", severity: "error", message: `${detail} в «${token.normalized}»` });
    }
  } else {
    elements = parsed.elements;
    charge = parsed.charge;
    mass = molarMass(parsed.elements);
    if (mass === 0) {
      const missing = Object.keys(parsed.elements);
      issues.push({
        type: "zero-mass",
        severity: "error",
        message: `нулевая масса у «${token.normalized}»: элементов ${missing.join(", ")} нет в таблице MASSES`,
      });
    }

    const valence = valenceWarning(parsed.elements, parsed.charge);
    if (valence) issues.push({ type: "valence", severity: "warning", message: valence });
  }

  return {
    input: raw,
    normalized: token.normalized,
    ok: !issues.some((issue) => issue.severity === "error"),
    issues,
    elements,
    charge,
    mass,
  };
}

/**
 * Предупреждение по валентности: для нейтральной частицы сумма валентностей
 * чётна (валентности спариваются в связи); у иона чётность совпадает с чётностью
 * заряда. Проверяем только когда все элементы имеют однозначную валентность.
 */
export function valenceWarning(elements: Record<string, number>, charge = 0): string | null {
  let total = 0;
  for (const [element, count] of Object.entries(elements)) {
    const valence = FIXED_VALENCE[element];
    if (valence == null) return null;
    total += valence * count;
  }
  if ((total - charge) % 2 !== 0) {
    const terms = Object.entries(elements)
      .map(([element, count]) => `${element}×${FIXED_VALENCE[element]}${count > 1 ? `·${count}` : ""}`)
      .join(" + ");
    return `нечётная сумма валентностей (${total}${charge ? `, заряд ${charge > 0 ? "+" : ""}${charge}` : ""}): ${terms} — проверьте формулу`;
  }
  return null;
}

const TOKEN_CHARS = /[A-Za-zА-Яа-яЁё0-9₀-₉⁰-⁹¹²³⁺⁻()[\]]/;
const NEXT_TOKEN_CHAR = /[A-Za-zА-Яа-яЁё0-9₀-₉⁰-⁹¹²³([]/;

/**
 * Извлекает из текста токены, похожие на химические формулы.
 * «+» разделяет слагаемые уравнения, но остаётся в токене как заряд
 * («Na+»); дефис/ен-даш между группами — структурная связь, а «=» — двойная.
 */
export function extractFormulaCandidates(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  let current = "";
  let bracketDepth = 0;
  let parenDepth = 0;

  const flush = () => {
    const token = trimProseBrackets(current);
    current = "";
    bracketDepth = 0;
    parenDepth = 0;
    if (!token) return;
    if (/^[0-9]/.test(token)) return; // коэффициент реакции/гидрата: «2H2O», «5H2O»
    if (decideCandidate(token) == null) return;
    if (seen.has(token)) return;
    seen.add(token);
    found.push(token);
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1] ?? "";
    if (TOKEN_CHARS.test(ch)) {
      if (ch === "[") bracketDepth += 1;
      if (ch === "]") bracketDepth = Math.max(0, bracketDepth - 1);
      if (ch === "(") parenDepth += 1;
      if (ch === ")") parenDepth = Math.max(0, parenDepth - 1);
      current += ch;
      continue;
    }
    if (ch === "=" || ch === "≡") {
      if (current !== "" && NEXT_TOKEN_CHAR.test(next)) {
        current += ch;
        continue;
      }
      flush();
      continue;
    }
    if (ch === "-" || ch === "–") {
      if (current !== "" && (next === "" || NEXT_TOKEN_CHAR.test(next) || next === ")" || next === "]" || /\s/.test(next))) {
        current += ch === "–" ? "-" : ch;
        continue;
      }
      flush();
      continue;
    }
    if (ch === "+" || ch === "−") {
      if (current !== "" && (bracketDepth > 0 || parenDepth > 0 || next === "" || !NEXT_TOKEN_CHAR.test(next))) {
        current += ch === "−" ? "-" : ch;
        continue;
      }
      flush();
      continue;
    }
    flush();
  }
  flush();
  return found;
}

/** Пакетная проверка текста: все найденные формулы по порядку. */
export function checkTextFormulas(text: string): FormulaCheckResult[] {
  return extractFormulaCandidates(text).map((token) => checkFormula(token));
}
