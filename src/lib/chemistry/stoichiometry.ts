/**
 * Стехиометрия по массе: уравнение реакции + масса известного вещества →
 * масса и количество искомого продукта, с пошаговым разбором.
 *
 * Зачем отдельно от `ReactionBalancer`: тот только расставляет коэффициенты,
 * а здесь считается количественная задача «сколько продукта получится из
 * навески». Это самая частая формула школьного/вузовского курса:
 *
 *   M(B) = … г/моль  →  n(B) = m/M  →  по коэффициентам  →  m(продукта) = n·M
 *
 * Молярные массы берутся не из таблицы в этом файле, а из снимка
 * периодической таблицы `src/data/chemical-elements.json` (через
 * `getElementBySymbol`) — единственного источника атомных масс в проекте.
 *
 * Вход принимает уравнение как с коэффициентами, так и без них:
 * - без коэффициентов — подбирает решатель из `balance.ts`;
 * - с коэффициентами — они проверяются на баланс атомов и заряда, и
 *   несбалансированная запись даёт ошибку, а не тихо пересчитывается.
 *
 * Массы известных веществ могут быть заданы для нескольких реагентов сразу:
 * тогда недостающий реагент определяется как лимитирующий (по ξ = n/коэф.),
 * а остальные помечаются избытком.
 */

import { balanceEquation, parseFormula } from "@/lib/chemistry/balance";
import { getElementBySymbol } from "@/lib/elements";

/* -------------------------------------------------------------------------- */
/* Разбор уравнения                                                           */
/* -------------------------------------------------------------------------- */

export type ReactionTerm = {
  formula: string;
  coefficient: number;
  role: "reactant" | "product";
  /** Заряд формульной единицы: у нейтральных 0, у ионов — числом. */
  charge: number;
};

export type ReactionDisplay = {
  reactants: ReactionTerm[];
  products: ReactionTerm[];
  /** Уравнение с коэффициентами: "2 H2 + O2 -> 2 H2O". */
  balanced: string;
  /** true — коэффициенты ввёл пользователь, false — подобраны решателем. */
  coefficientsFromInput: boolean;
};

const ARROW = /->|→|=>|=/;

/** Разделение стороны на слагаемые: «+» внутри скобок иона не считается. */
function splitSide(side: string, label: string): string[] {
  if (!side.trim()) throw new Error(`Пустая ${label} часть уравнения`);
  const terms: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of side) {
    if (ch === "[" || ch === "(") depth += 1;
    if (ch === "]" || ch === ")") depth -= 1;
    if (ch === "+" && depth === 0) {
      terms.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  terms.push(current);
  const cleaned = terms.map((term) => term.trim());
  if (cleaned.some((term) => !term)) {
    throw new Error(`Пустое слагаемое в ${label} части — проверьте знаки «+»`);
  }
  return cleaned;
}

/** «2H2» → коэффициент 2 и формула «H2»; «H2O» → 1 и «H2O». */
function splitCoefficient(term: string): { coefficient: number | null; formula: string } {
  const match = term.match(/^(\d+)\s*(.+)$/);
  if (!match) return { coefficient: null, formula: term };
  const coefficient = Number(match[1]);
  if (!Number.isInteger(coefficient) || coefficient <= 0) {
    throw new Error(`Некорректный коэффициент «${match[1]}» у вещества «${match[2]}»`);
  }
  return { coefficient, formula: match[2].trim() };
}

function termFromFormula(formula: string, coefficient: number, role: ReactionTerm["role"]): ReactionTerm {
  const parsed = parseFormula(formula);
  if (!parsed || Object.keys(parsed.elements).length === 0) {
    throw new Error(`Не удалось разобрать формулу «${formula}»`);
  }
  return { formula, coefficient, role, charge: parsed.charge };
}

function formatTerm(term: ReactionTerm): string {
  return term.coefficient === 1 ? term.formula : `${term.coefficient} ${term.formula}`;
}

function renderBalanced(reactants: ReactionTerm[], products: ReactionTerm[]): string {
  return `${reactants.map(formatTerm).join(" + ")} -> ${products.map(formatTerm).join(" + ")}`;
}

/** Атомы и заряд по каждой стороне — для проверки введённых коэффициентов. */
function sideTotals(terms: ReactionTerm[]): { elements: Map<string, number>; charge: number } {
  const elements = new Map<string, number>();
  let charge = 0;
  for (const term of terms) {
    const parsed = parseFormula(term.formula);
    if (!parsed) throw new Error(`Не удалось разобрать формулу «${term.formula}»`);
    for (const [element, count] of Object.entries(parsed.elements)) {
      elements.set(element, (elements.get(element) ?? 0) + count * term.coefficient);
    }
    charge += parsed.charge * term.coefficient;
  }
  return { elements, charge };
}

/** Расхождения баланса: «H: 4 слева, 2 справа». Пустой массив — всё сходится. */
function balanceMismatches(reactants: ReactionTerm[], products: ReactionTerm[]): string[] {
  const left = sideTotals(reactants);
  const right = sideTotals(products);
  const mismatches: string[] = [];
  const elements = new Set([...left.elements.keys(), ...right.elements.keys()]);
  for (const element of [...elements].sort()) {
    const a = left.elements.get(element) ?? 0;
    const b = right.elements.get(element) ?? 0;
    if (a !== b) mismatches.push(`${element}: ${a} слева, ${b} справа`);
  }
  if (left.charge !== right.charge) {
    mismatches.push(`заряд: ${left.charge} слева, ${right.charge} справа`);
  }
  return mismatches;
}

/**
 * Разбор уравнения реакции. Коэффициенты либо берутся из записи (и тогда
 * проверяются), либо подбираются решателем `balanceEquation`.
 */
export function readReaction(equation: string): ReactionDisplay {
  const raw = String(equation || "").trim();
  if (!raw) throw new Error("Введите уравнение реакции");

  const arrowMatch = raw.match(ARROW);
  if (!arrowMatch || arrowMatch.index === undefined) {
    throw new Error("Не найден знак реакции — используйте «->», «→» или «=»");
  }
  const arrow = arrowMatch[0];
  const leftTerms = splitSide(raw.slice(0, arrowMatch.index), "левая");
  const rightTerms = splitSide(raw.slice(arrowMatch.index + arrow.length), "правая");

  const leftSplit = leftTerms.map(splitCoefficient);
  const rightSplit = rightTerms.map(splitCoefficient);
  const hasInputCoefficients = [...leftSplit, ...rightSplit].some((item) => item.coefficient !== null);

  if (!hasInputCoefficients) {
    const solved = balanceEquation(raw);
    if (!solved.ok) {
      throw new Error(solved.error || "Не удалось сбалансировать уравнение");
    }
    const reactants = solved.reactants.map((formula, index) =>
      termFromFormula(formula, solved.coefficients[index], "reactant"),
    );
    const products = solved.products.map((formula, index) =>
      termFromFormula(formula, solved.coefficients[solved.reactants.length + index], "product"),
    );
    return {
      reactants,
      products,
      balanced: solved.balanced ?? renderBalanced(reactants, products),
      coefficientsFromInput: false,
    };
  }

  const reactants = leftSplit.map((item) => termFromFormula(item.formula, item.coefficient ?? 1, "reactant"));
  const products = rightSplit.map((item) => termFromFormula(item.formula, item.coefficient ?? 1, "product"));
  const mismatches = balanceMismatches(reactants, products);
  if (mismatches.length > 0) {
    throw new Error(
      `Уравнение не сбалансировано: ${mismatches.join("; ")}. ` +
        "Исправьте коэффициенты или уберите их — решатель подберёт сам.",
    );
  }
  return {
    reactants,
    products,
    balanced: renderBalanced(reactants, products),
    coefficientsFromInput: true,
  };
}

/* -------------------------------------------------------------------------- */
/* Молярные массы                                                             */
/* -------------------------------------------------------------------------- */

export type MolarMassBreakdown = {
  mass: number;
  parts: Array<{ element: string; count: number; atomicMass: number }>;
};

/** Молярная масса по атомным массам периодической таблицы (снимок проекта). */
export function molarMassOf(formula: string): MolarMassBreakdown {
  const parsed = parseFormula(formula);
  if (!parsed || Object.keys(parsed.elements).length === 0) {
    throw new Error(`Не удалось разобрать формулу «${formula}»`);
  }
  let mass = 0;
  const parts: MolarMassBreakdown["parts"] = [];
  for (const [element, count] of Object.entries(parsed.elements)) {
    const entry = getElementBySymbol(element);
    if (!entry) throw new Error(`Элемент ${element} отсутствует в периодической таблице`);
    mass += entry.atomic_mass * count;
    parts.push({ element, count, atomicMass: entry.atomic_mass });
  }
  return { mass, parts };
}

/** «2·1,008 + 1·15,999» — раскладка для шага «M(B) = … г/моль». */
function compositionText(parts: MolarMassBreakdown["parts"]): string {
  return parts.map((part) => `${part.count}·${formatNumber(part.atomicMass, 3)}`).join(" + ");
}

/** Русская запись числа: десятичная запятая, без хвостовых нулей. */
export function formatNumber(value: number, digits = 3): string {
  const rounded = Number(value.toFixed(digits));
  return String(rounded).replace(".", ",");
}

/* -------------------------------------------------------------------------- */
/* Расчёт                                                                     */
/* -------------------------------------------------------------------------- */

export type StoichiometryInput = {
  equation: string;
  /** Массы известных реагентов, г. Нужно хотя бы одно значение больше нуля. */
  known: Array<{ formula: string; mass: number }>;
  /** Формула искомого продукта. */
  target: string;
};

export type KnownAmount = {
  formula: string;
  coefficient: number;
  molarMass: number;
  /** Введённая масса, г. */
  mass: number;
  /** Количество введённой навески, моль. */
  moles: number;
  /** Сколько реально вступает в реакцию с учётом лимита, моль и г. */
  consumedMoles: number;
  consumedMass: number;
  /** Остаток, г: у лимитирующего нулевой. */
  excessMass: number;
  excess: boolean;
};

export type TargetAmount = {
  formula: string;
  coefficient: number;
  molarMass: number;
  moles: number;
  mass: number;
};

export type StoichiometryResult = {
  balanced: string;
  coefficientsFromInput: boolean;
  /** ξ — сколько раз уравнение прошло целиком, моль. */
  extent: number;
  /** Формула реагента, задающего выход. */
  limiting: string;
  known: KnownAmount[];
  target: TargetAmount;
  steps: string[];
  warnings: string[];
  notes: string[];
};

const EPSILON = 1e-9;

export function stoichiometry(input: StoichiometryInput): StoichiometryResult {
  const reaction = readReaction(input.equation);
  const targetFormula = String(input.target || "").trim();
  if (!targetFormula) throw new Error("Укажите вещество, массу которого нужно найти");

  const targetTerm = reaction.products.find((term) => term.formula === targetFormula);
  if (!targetTerm) {
    throw new Error(
      `«${targetFormula}» не продукт этой реакции. Продукты: ${reaction.products
        .map((term) => term.formula)
        .join(", ")}`,
    );
  }

  const known = input.known.filter((item) => item.formula && Number.isFinite(item.mass) && item.mass > 0);
  if (known.length === 0) throw new Error("Укажите массу хотя бы одного реагента (больше нуля)");

  const unique = new Set<string>();
  for (const item of known) {
    if (item.formula === targetFormula) throw new Error("Искомое вещество не может быть известным одновременно");
    if (unique.has(item.formula)) throw new Error(`Масса «${item.formula}» указана дважды`);
    unique.add(item.formula);
  }

  const knownAmounts: KnownAmount[] = known.map((item) => {
    const term = reaction.reactants.find((candidate) => candidate.formula === item.formula);
    if (!term) {
      if (reaction.products.some((candidate) => candidate.formula === item.formula)) {
        throw new Error(
          `«${item.formula}» — продукт. Задайте массу реагента, а продукт выберите как искомое вещество.`,
        );
      }
      throw new Error(
        `«${item.formula}» нет среди реагентов. Реагенты: ${reaction.reactants
          .map((candidate) => candidate.formula)
          .join(", ")}`,
      );
    }
    const molarMass = molarMassOf(item.formula).mass;
    const moles = item.mass / molarMass;
    return {
      formula: item.formula,
      coefficient: term.coefficient,
      molarMass,
      mass: item.mass,
      moles,
      consumedMoles: 0,
      consumedMass: 0,
      excessMass: item.mass,
      excess: false,
    };
  });

  // ξ = n/коэф. — сколько молей «единиц уравнения» может дать каждый реагент.
  // Лимитирует тот, у кого ξ минимальна.
  const extents = knownAmounts.map((item) => ({ formula: item.formula, extent: item.moles / item.coefficient }));
  const limiting = extents.reduce((best, item) => (item.extent < best.extent ? item : best));
  const extent = limiting.extent;

  for (const item of knownAmounts) {
    item.consumedMoles = extent * item.coefficient;
    item.consumedMass = item.consumedMoles * item.molarMass;
    item.excessMass = Math.max(0, item.mass - item.consumedMass);
    item.excess = item.excessMass > Math.max(item.mass * 1e-9, EPSILON);
  }

  const target: TargetAmount = {
    formula: targetTerm.formula,
    coefficient: targetTerm.coefficient,
    molarMass: molarMassOf(targetTerm.formula).mass,
    moles: extent * targetTerm.coefficient,
    mass: 0,
  };
  target.mass = target.moles * target.molarMass;

  const steps: string[] = [];
  const warnings: string[] = [];

  if (!reaction.coefficientsFromInput) {
    steps.push(`Уравниваем реакцию: ${reaction.balanced}.`);
  } else {
    steps.push(`Коэффициенты из условия: ${reaction.balanced} — баланс атомов сходится.`);
  }

  for (const item of knownAmounts) {
    const breakdown = molarMassOf(item.formula);
    steps.push(`M(${item.formula}) = ${compositionText(breakdown.parts)} = ${formatNumber(breakdown.mass, 3)} г/моль.`);
    steps.push(
      `n(${item.formula}) = m/M = ${formatNumber(item.mass, 3)} / ${formatNumber(item.molarMass, 3)} = ${formatNumber(item.moles, 3)} моль.`,
    );
  }

  if (knownAmounts.length > 1) {
    const compare = knownAmounts
      .map((item, index) => `ξ(${item.formula}) = n/${item.coefficient} = ${formatNumber(extents[index].extent, 3)} моль`)
      .join("; ");
    steps.push(`${compare}. Лимитирует ${limiting.formula}: у него меньше ξ, дальше реакция не идёт.`);
  } else {
    steps.push(`ξ = n(${limiting.formula})/${knownAmounts[0].coefficient} = ${formatNumber(extent, 3)} моль — столько раз проходит уравнение.`);
  }

  const limitingTerm = reaction.reactants.find((term) => term.formula === limiting.formula);
  if (!limitingTerm) throw new Error("Внутренняя ошибка: лимитирующий реагент потерян");
  steps.push(
    `по коэффициентам: n(${target.formula}) = (${target.coefficient}/${limitingTerm.coefficient})·n(${limiting.formula}) = ${formatNumber(target.moles, 3)} моль.`,
  );
  const targetBreakdown = molarMassOf(target.formula);
  steps.push(`M(${target.formula}) = ${compositionText(targetBreakdown.parts)} = ${formatNumber(target.molarMass, 3)} г/моль.`);
  steps.push(
    `m(${target.formula}) = n·M = ${formatNumber(target.moles, 3)} · ${formatNumber(target.molarMass, 3)} = ${formatNumber(target.mass, 3)} г.`,
  );
  steps.push(`Ответ: m(${target.formula}) = ${formatNumber(target.mass, 3)} г, n = ${formatNumber(target.moles, 3)} моль.`);

  for (const item of knownAmounts) {
    if (item.excess) {
      warnings.push(
        `${item.formula} в избытке: прореагирует ${formatNumber(item.consumedMass, 3)} г из ${formatNumber(item.mass, 3)} г, останется ${formatNumber(item.excessMass, 3)} г.`,
      );
    }
  }
  if (knownAmounts.length > 1) {
    const ties = extents.filter((item) => Math.abs(item.extent - extent) <= extent * 1e-9);
    if (ties.length > 1) {
      warnings.push(
        `Реагенты ${ties.map((item) => item.formula).join(" и ")} взяты в стехиометрическом соотношении — лимитирующего нет, оба израсходуются полностью.`,
      );
    }
  }

  const notes = [
    "Молярные массы — средние атомные массы из периодической таблицы проекта (src/data/chemical-elements.json).",
    "Расчёт предполагает, что реакция идёт до конца по уравнению и выход равен 100 %: равновесие, потери и побочные реакции не учтены.",
  ];
  const ionic = reaction.reactants.some((term) => term.charge !== 0) || reaction.products.some((term) => term.charge !== 0);
  if (ionic) {
    notes.push("Уравнение ионное: масса относится к формульным единицам, а не к гидратированным ионам в растворе.");
  }

  return {
    balanced: reaction.balanced,
    coefficientsFromInput: reaction.coefficientsFromInput,
    extent,
    limiting: limiting.formula,
    known: knownAmounts,
    target,
    steps,
    warnings,
    notes,
  };
}
