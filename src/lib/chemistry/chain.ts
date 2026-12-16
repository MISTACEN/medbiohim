/**
 * Проверка цепочек превращений (пак 7, стр. 46).
 *
 * Цепочка записывается как в методичке: вещества через стрелки, условия — в
 * скобках или квадратных скобках перед стрелкой:
 *
 *   CH4 —(Cl2, hv)→ CH3Cl —(NaOH, H2O)→ CH3OH —[Cu, t°]→ HCHO
 *
 * Студент присылает массив уравнений (по одному на каждый переход) или одну
 * строку, где уравнения разделены переводом строки или «;». Проверяется каждый
 * переход отдельно:
 *  - уравнение разбирается и уравнено по атомам и заряду;
 *  - слева есть исходное вещество перехода, справа — целевое;
 *  - условия стрелки (если заданы) отражены в уравнении или в поле conditions.
 *
 * Ответ всегда пошаговый: студент видит, какой переход не сошёлся и почему.
 */

import { checkEquation, parseEquation, sameSubstance } from "./reaction-parse";

export type ChainLink = {
  /** Номер перехода, с 1. */
  index: number;
  from: string;
  to: string;
  /** Условия над стрелкой как записаны в цепочке ("" — не заданы). */
  conditions: string;
  /** Условия по отдельным пунктам: «Cl2, hv» → ["Cl2", "hv"]. */
  conditionItems: string[];
};

export type ParsedChain = {
  raw: string;
  links: ChainLink[];
  problems: string[];
};

/** Стрелки цепочки: →, ⇒, ⟶, =>, ->, --> с необязательными условиями перед ними. */
const ARROW =
  /\s*(?:[-—–]{1,2}\s*)?(?:\(([^()]*)\)|\[([^\[\]]*)\])?\s*(?:→|⇒|⟶|=>|-+>)\s*/g;

function cleanSubstance(value: string): string {
  return value
    .replace(/\s*\((?:тв|газ|ж|водн|р-р|aq|s|g|l)\.?\)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitConditionItems(conditions: string): string[] {
  return conditions
    .split(/[,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Разбирает строку цепочки. Никогда не бросает исключений. */
export function parseChain(chain: string): ParsedChain {
  const raw = String(chain ?? "").trim();
  const problems: string[] = [];
  if (!raw) return { raw, links: [], problems: ["Пустая цепочка превращений"] };

  const parts: string[] = [];
  const conditions: string[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  ARROW.lastIndex = 0;
  while ((match = ARROW.exec(raw)) !== null) {
    parts.push(raw.slice(lastIndex, match.index));
    conditions.push((match[1] ?? match[2] ?? "").trim());
    lastIndex = match.index + match[0].length;
  }
  parts.push(raw.slice(lastIndex));

  const substances = parts.map(cleanSubstance);
  if (substances.length < 2) {
    return { raw, links: [], problems: ["В цепочке не найдено ни одной стрелки превращения"] };
  }
  if (substances.some((item) => !item)) {
    problems.push("Между стрелками пропущено вещество");
  }
  const links: ChainLink[] = [];
  for (let i = 0; i < substances.length - 1; i += 1) {
    const from = substances[i];
    const to = substances[i + 1];
    if (!from || !to) continue;
    links.push({
      index: links.length + 1,
      from,
      to,
      conditions: conditions[i] ?? "",
      conditionItems: splitConditionItems(conditions[i] ?? ""),
    });
  }
  if (!links.length) problems.push("В цепочке не найдено ни одного полного перехода");
  return { raw, links, problems };
}

export type ChainAnswer = string | { equation: string; conditions?: string };

export type ChainStepResult = {
  index: number;
  from: string;
  to: string;
  equation: string;
  ok: boolean;
  problems: string[];
  hint?: string;
};

export type ChainCheck = {
  ok: boolean;
  steps: ChainStepResult[];
  /** Сколько переходов не сдано или не сошлось. */
  failed: number;
  summary: string;
};

export type ChainCheckOptions = {
  /** Проверять ли условия над стрелкой (по умолчанию да). */
  checkConditions?: boolean;
};

const TEMPERATURE_WORDS = ["t", "t°", "°c", "нагрев", "нагревание", "нагреть", "heat"];
const LIGHT_WORDS = ["hv", "hν", "свет", "освещение", "уф", "light"];

function normalizeText(value: string): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (digit) => String("₀₁₂₃₄₅₆₇₈₉".indexOf(digit)))
    .replace(/\s+/g, " ")
    .trim();
}

function conditionSatisfied(item: string, actual: string): boolean {
  const need = normalizeText(item).replace(/[()]/g, "");
  if (!need) return true;
  const hay = normalizeText(actual);
  if (hay.includes(need)) return true;
  const tokens = need.split(/[^0-9a-zа-я°]+/).filter((token) => token.length > 0);
  const meaningful = tokens.filter((token) => token.length > 1 || /\d/.test(token));
  if (!meaningful.length) return true;
  if (meaningful.some((token) => TEMPERATURE_WORDS.includes(token)) && TEMPERATURE_WORDS.some((word) => hay.includes(word))) {
    return true;
  }
  if (meaningful.some((token) => LIGHT_WORDS.includes(token)) && LIGHT_WORDS.some((word) => hay.includes(word))) {
    return true;
  }
  return meaningful.some((token) => hay.includes(token));
}

function normalizeAnswers(answers: ChainAnswer[] | string): Array<{ equation: string; conditions: string }> {
  const list: ChainAnswer[] = typeof answers === "string" ? answers.split(/[\n;]+/).filter((part) => part.trim()) : answers;
  return list.map((item) =>
    typeof item === "string"
      ? { equation: item.trim(), conditions: "" }
      : { equation: String(item?.equation ?? "").trim(), conditions: String(item?.conditions ?? "").trim() },
  );
}

/**
 * Проверяет цепочку по ответам студента. `answers[i]` — уравнение i-го перехода.
 * Если ответов меньше, чем переходов, недостающие помечаются как невыполненные.
 */
export function checkChain(
  chain: string | ParsedChain,
  answers: ChainAnswer[] | string,
  options: ChainCheckOptions = {},
): ChainCheck {
  const parsed = typeof chain === "string" ? parseChain(chain) : chain;
  const checkConditions = options.checkConditions !== false;
  if (!parsed.links.length) {
    return {
      ok: false,
      steps: [],
      failed: 0,
      summary: parsed.problems.join("; ") || "В цепочке не найдено переходов",
    };
  }
  const given = normalizeAnswers(answers);
  const steps: ChainStepResult[] = parsed.links.map((link, position) => {
    const answer = given[position];
    const equation = answer?.equation ?? "";
    const problems: string[] = [];
    if (!equation) {
      return {
        index: link.index,
        from: link.from,
        to: link.to,
        equation,
        ok: false,
        problems: [`Переход ${link.index} не заполнен: нужно уравнение «${link.from} → ${link.to}»`],
        hint: `Напишите уравнение реакции, в котором ${link.from} превращается в ${link.to}.`,
      };
    }

    const check = checkEquation(equation);
    if (!check.ok) {
      if (check.parsed) {
        problems.push(check.message);
      } else {
        problems.push(check.problems.join("; ") || "Уравнение не удалось разобрать");
      }
    }

    if (check.parsed) {
      const reactants = check.parsed.reactants.map((term) => term.formula);
      const products = check.parsed.products.map((term) => term.formula);
      if (!reactants.some((formula) => sameSubstance(formula, link.from))) {
        problems.push(`Слева нет исходного вещества перехода — «${link.from}»`);
      }
      if (!products.some((formula) => sameSubstance(formula, link.to))) {
        problems.push(`Справа нет продукта перехода — «${link.to}»`);
      }
    }

    if (checkConditions && link.conditionItems.length) {
      const actual = `${equation} ${answer?.conditions ?? ""}`;
      const missing = link.conditionItems.filter((item) => !conditionSatisfied(item, actual));
      if (missing.length) {
        problems.push(`Не отражены условия стрелки: ${missing.join(", ")}`);
      }
    }

    const ok = problems.length === 0;
    return {
      index: link.index,
      from: link.from,
      to: link.to,
      equation,
      ok,
      problems,
      hint: ok
        ? undefined
        : `Переход ${link.index}: ${link.from} → ${link.to}. Проверьте коэффициенты, состав веществ и условия над стрелкой.`,
    };
  });

  const failed = steps.filter((step) => !step.ok).length;
  const ok = failed === 0;
  const summary = ok
    ? `Все переходы цепочки верны (${steps.length} из ${steps.length}).`
    : `Верно ${steps.length - failed} из ${steps.length} переходов. Первый нерешённый — №${
        steps.find((step) => !step.ok)?.index ?? 1
      }: ${steps.find((step) => !step.ok)?.problems[0] ?? "см. разбор"}`;

  return { ok, steps, failed, summary };
}

/** Разбор одного перехода: уравнение корректно для данного звена? */
export function checkChainLink(link: ChainLink, equation: string, conditions = ""): ChainStepResult {
  const single = checkChain(
    { raw: `${link.from} → ${link.to}`, links: [link], problems: [] },
    [{ equation, conditions }],
  );
  return single.steps[0] ?? {
    index: link.index,
    from: link.from,
    to: link.to,
    equation,
    ok: false,
    problems: ["Не удалось проверить переход"],
  };
}

/** Полезно для редактора: извлекает все вещества цепочки по порядку. */
export function chainSubstances(chain: string): string[] {
  const parsed = parseChain(chain);
  const result: string[] = [];
  for (const link of parsed.links) {
    if (!result.length) result.push(link.from);
    result.push(link.to);
  }
  return result;
}

export { parseEquation };
