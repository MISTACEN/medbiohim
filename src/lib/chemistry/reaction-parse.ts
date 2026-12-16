/**
 * Разбор и проверка уравнения реакции со коэффициентами.
 *
 * Штатный балансировщик `balance.ts` принимает уравнение БЕЗ коэффициентов и
 * подбирает их сам. Для проверки решения студента нужно обратное: прочитать
 * уже написанное уравнение с коэффициентами и сказать, что именно не сошлось —
 * какой элемент слева и справа, какая степень окисления/заряд. Поэтому здесь
 * свой разбор по частям, а формулы берутся из того же `parseFormula`.
 *
 * Модуль не бросает исключений: всё, что не удалось разобрать, возвращается
 * списком `problems` по-русски, пригодным для показа студенту.
 */

import { parseFormula } from "./balance";

export type EquationTerm = {
  /** Как вещество записано в уравнении (без коэффициента). */
  formula: string;
  coefficient: number;
  composition: Record<string, number>;
  charge: number;
};

export type ParsedEquation = {
  reactants: EquationTerm[];
  products: EquationTerm[];
};

export type BalanceIssue = {
  kind: "element" | "charge";
  label: string;
  left: number;
  right: number;
};

export type EquationCheck = {
  ok: boolean;
  parsed: ParsedEquation | null;
  issues: BalanceIssue[];
  problems: string[];
  /** Готовая фраза для разбора: что не сходится. */
  message: string;
};

const ARROW = /\s*(?:->|→|=>|⇒|⟶|⇌|⇄|=)\s*/;

/** Индексы и заряды из юникода в ASCII: H₂SO₄ → H2SO4, Fe³⁺ → Fe3+. */
export function formulaAscii(input: string): string {
  return String(input ?? "")
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (digit) => String("₀₁₂₃₄₅₆₇₈₉".indexOf(digit)))
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/g, (sign) => {
      const index = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻".indexOf(sign);
      return index < 10 ? String(index) : index === 10 ? "+" : "-";
    });
}

/** Ключ вещества для сравнения: без пробелов, дефисов и регистра. */
export function substanceKey(formula: string): string {
  return formulaAscii(formula)
    .replace(/\s+/g, "")
    .replace(/[–—−]/g, "-")
    .replace(/-/g, "")
    .toLowerCase();
}

/** Состав вещества по формуле; `null`, если формула не разбирается. */
export function substanceComposition(formula: string): { composition: Record<string, number>; charge: number } | null {
  const ascii = formulaAscii(formula).trim();
  if (!ascii) return null;
  const compact = ascii.replace(/\s+/g, "").replace(/[–—−]/g, "-");
  if (!compact) return null;

  let parsed = parseFormula(compact);

  // Голый ион без квадратных скобок: Fe3+, SO4 2-, CH3COO-, H+.
  // Штатный парсер понимает заряд только в скобках — приводим к его записи.
  // Проверяем ДО удаления дефисов, иначе «CH3COO-» молча станет нейтральным.
  if (!parsed && /[+-]$/.test(compact)) {
    const ion = ascii.replace(/[–—−]/g, "-").match(/^(.+?)\s?(\d*)([+-])$/);
    if (ion) {
      const head = ion[1].replace(/\s+/g, "").replace(/-/g, "");
      const digits = ion[2] ?? "";
      const sign = ion[3];
      const single = /^[A-Z][a-z]?\d+$/.test(head);
      const body = single ? head : `${head}${digits && !/\d$/.test(head) ? digits : ""}`;
      const chargePart = single ? head.replace(/^[A-Z][a-z]?/, "") + sign : `${digits ? " " + digits : ""}${sign}`;
      parsed = parseFormula(`[${body}${chargePart}]`);
    }
  }

  // Конденсированная запись связей дефисами: CH3-CH2-OH → CH3CH2OH.
  if (!parsed) {
    const bondless = compact.replace(/-/g, "");
    parsed = parseFormula(bondless);
  }

  if (!parsed) return null;
  return { composition: parsed.elements, charge: parsed.charge };
}

/**
 * Одно ли и то же вещество записано двумя способами.
 * Сначала сравниваем запись буквально (CH₃Cl = CH3Cl = CH3-Cl), затем —
 * состав: C2H5OH и C2H6O считаются одной частицей, если обе формулы разобраны.
 * Изомеры этим различить нельзя — это сознательное ограничение школьной проверки.
 */
export function sameSubstance(a: string, b: string): boolean {
  const ka = substanceKey(a);
  const kb = substanceKey(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  const ca = substanceComposition(a);
  const cb = substanceComposition(b);
  if (!ca || !cb) return false;
  if (ca.charge !== cb.charge) return false;
  const keys = new Set([...Object.keys(ca.composition), ...Object.keys(cb.composition)]);
  for (const key of keys) {
    if ((ca.composition[key] ?? 0) !== (cb.composition[key] ?? 0)) return false;
  }
  return true;
}

/**
 * Разрезает сторону уравнения на вещества по « + » с пробелами.
 * Плюс заряда иона (Fe3+, [Fe3+]) разделителем не считается: он без пробелов
 * или внутри квадратных скобок. Если пробелов вокруг плюса нет вовсе, а
 * веществ явно больше одного — вернём один элемент, и разбор честно скажет,
 * что запись не разделить.
 */
export function splitSideTerms(side: string): string[] {
  const text = String(side ?? "").trim();
  if (!text) return [];
  if (!/\s\+\s/.test(text)) return [text];
  return text
    .split(/\s+\+\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function parseTerm(raw: string): { term: EquationTerm | null; problem?: string } {
  const text = raw.trim();
  if (!text) return { term: null, problem: "Пустое вещество в уравнении" };
  const coefficientMatch = text.match(/^(\d+)\s*/);
  const coefficient = coefficientMatch ? Number(coefficientMatch[1]) : 1;
  if (coefficientMatch && (!Number.isInteger(coefficient) || coefficient <= 0)) {
    return { term: null, problem: `Некорректный коэффициент в «${text}»` };
  }
  const formula = coefficientMatch ? text.slice(coefficientMatch[0].length).trim() : text;
  if (!formula) return { term: null, problem: `После коэффициента нет формулы в «${text}»` };
  const parsed = substanceComposition(formula);
  if (!parsed) return { term: null, problem: `Не удалось разобрать формулу «${formula}»` };
  return {
    term: {
      formula,
      coefficient,
      composition: parsed.composition,
      charge: parsed.charge,
    },
  };
}

/** Разбирает уравнение на реагенты и продукты. Не бросает исключений. */
export function parseEquation(equation: string): { parsed: ParsedEquation | null; problems: string[] } {
  const problems: string[] = [];
  const raw = formulaAscii(equation).trim();
  if (!raw) return { parsed: null, problems: ["Введите уравнение реакции"] };
  const match = raw.match(ARROW);
  if (!match || match.index === undefined) {
    return { parsed: null, problems: ["Не найден знак реакции — используйте «->» или «→»"] };
  }
  const leftRaw = raw.slice(0, match.index);
  const rightRaw = raw.slice(match.index + match[0].length);
  const leftTerms = splitSideTerms(leftRaw);
  const rightTerms = splitSideTerms(rightRaw);
  if (!leftTerms.length || !rightTerms.length) {
    return { parsed: null, problems: ["Нужно хотя бы одно вещество слева и одно справа от стрелки"] };
  }
  if (leftTerms.length === 1 && /\S\+\S/.test(leftRaw) && !/^\[/.test(leftRaw.trim())) {
    problems.push("Разделите вещества знаком « + » с пробелами: «H2 + O2»");
  }

  const parseSide = (terms: string[]): EquationTerm[] => {
    const result: EquationTerm[] = [];
    for (const rawTerm of terms) {
      const { term, problem } = parseTerm(rawTerm);
      if (problem) problems.push(problem);
      if (term) result.push(term);
    }
    return result;
  };
  const reactants = parseSide(leftTerms);
  const products = parseSide(rightTerms);
  if (problems.length || !reactants.length || !products.length) return { parsed: null, problems };
  return { parsed: { reactants, products }, problems: [] };
}

function totals(terms: EquationTerm[]): { elements: Record<string, number>; charge: number } {
  const elements: Record<string, number> = {};
  let charge = 0;
  for (const term of terms) {
    for (const [element, count] of Object.entries(term.composition)) {
      elements[element] = (elements[element] ?? 0) + count * term.coefficient;
    }
    charge += term.charge * term.coefficient;
  }
  return { elements, charge };
}

function formatCount(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(4)));
}

const ELEMENT_NAMES: Record<string, string> = {
  H: "водород",
  O: "кислород",
  C: "углерод",
  N: "азот",
  S: "сера",
  P: "фосфор",
  Cl: "хлор",
  Br: "бром",
  I: "иод",
  F: "фтор",
  Na: "натрий",
  K: "калий",
  Ca: "кальций",
  Mg: "магний",
  Al: "алюминий",
  Fe: "железо",
  Cu: "медь",
  Zn: "цинк",
  Mn: "марганец",
  Cr: "хром",
  Ag: "серебро",
  Pb: "свинец",
  Ba: "барий",
  Li: "литий",
  Si: "кремний",
};

function elementLabel(symbol: string): string {
  const name = ELEMENT_NAMES[symbol];
  return name ? `${name} (${symbol})` : symbol;
}

/**
 * Проверяет, уравнено ли уравнение: совпадают ли атомы каждого элемента и
 * суммарный заряд слева и справа. Пустые `issues` при `ok: true` значат, что
 * запись разобрана и баланс сходится.
 */
export function checkEquation(equation: string): EquationCheck {
  const { parsed, problems } = parseEquation(equation);
  if (!parsed) {
    return {
      ok: false,
      parsed: null,
      issues: [],
      problems,
      message: problems.join("; "),
    };
  }
  const left = totals(parsed.reactants);
  const right = totals(parsed.products);
  const issues: BalanceIssue[] = [];
  const elements = [...new Set([...Object.keys(left.elements), ...Object.keys(right.elements)])].sort();
  for (const element of elements) {
    const l = left.elements[element] ?? 0;
    const r = right.elements[element] ?? 0;
    if (l !== r) issues.push({ kind: "element", label: element, left: l, right: r });
  }
  if (left.charge !== right.charge) {
    issues.push({ kind: "charge", label: "заряд", left: left.charge, right: right.charge });
  }
  const parts = issues.map((issue) =>
    issue.kind === "charge"
      ? `заряд: слева ${formatCount(issue.left)}, справа ${formatCount(issue.right)}`
      : `${elementLabel(issue.label)}: слева ${formatCount(issue.left)}, справа ${formatCount(issue.right)}`,
  );
  const ok = issues.length === 0 && problems.length === 0;
  return {
    ok,
    parsed,
    issues,
    problems,
    message: ok ? "Уравнение уравнено" : `Уравнение не уравнено — не сходится ${parts.join("; ")}`,
  };
}

/** Набор веществ стороны как мультимножество ключей — для сверки с эталоном. */
export function sideSubstanceKeys(terms: EquationTerm[]): string[] {
  return terms.map((term) => substanceKey(term.formula)).sort();
}
