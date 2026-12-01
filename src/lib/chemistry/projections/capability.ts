/**
 * Применима ли проекция к молекуле.
 * Правило: если по названию/SMILES видно, что рисовать нечего (ароматика,
 * тройная связь, нет кольца), — не рисуем «красивый мусор», а объясняем почему.
 * Если данных нет вовсе — рисуем учебную схему, но помечаем fidelity.
 */
import type { ProjectionInput, ProjectionKind } from "./types";

export interface MoleculeInfo {
  /** Есть ли вообще данные, на которые можно опереться. */
  known: boolean;
  /** Пользователь передал явную геометрию (centers/ring/substituents/front-back). */
  explicit: boolean;
  carbons: number;
  /** Углероды без кратных связей и ароматики — из них строится sp³-проекция. */
  sp3Carbons: number;
  aromaticAtoms: number;
  tripleBonds: number;
  doubleBonds: number;
  ringSizes: number[];
  /** Только ароматические атомы — бензол/пиридин и подобное. */
  aromaticOnly: boolean;
}

const AROMATIC_NAME = /бензол|фенол|толуол|анилин|пиридин|пиримидин|нафталин|бензойн|benzene|phenol|toluene|aniline|pyridine|pyrimidine|naphthalene|benzoic/i;
const ALKYNE_NAME = /ацетилен|этин|пропин|бутин|acetylene|ethyne|propyne|butyne/i;
const ALKENE_NAME = /этилен|этен|пропен|бутен|изопрен|стирол|ethylene|ethene|propene|butene|isoprene|styrene/i;

const TWO_LETTER = new Set(["Cl", "Br", "Si", "Se", "Sn", "Na", "Li", "Mg", "Al", "Ca", "Fe", "Zn", "Cu"]);

interface Token {
  symbol: string;
  aromatic: boolean;
  index: number;
  depth: number;
  /** Атом участвует в двойной связи. */
  sp2: boolean;
}

/** Минимальный токенизатор SMILES: атомы, связи, кольцевые замыкания. */
export function tokenizeSmiles(smiles: string): { atoms: Token[]; ringSizes: number[]; triple: number; double: number } {
  const atoms: Token[] = [];
  const closures: Array<{ digit: string; index: number }> = [];
  let triple = 0;
  let double = 0;
  let depth = 0;
  let pendingDouble = false;
  const markDouble = () => {
    if (!pendingDouble) return false;
    pendingDouble = false;
    const previous = atoms[atoms.length - 1];
    if (previous) previous.sp2 = true;
    return true;
  };
  let i = 0;
  while (i < smiles.length) {
    const ch = smiles[i];
    if (ch === "[") {
      const end = smiles.indexOf("]", i);
      const raw = smiles.slice(i + 1, end < 0 ? smiles.length : end);
      const match = raw.match(/^(\d*)([A-Z][a-z]?|[a-z])/);
      const symbol = match ? match[2] : raw.slice(0, 1);
      atoms.push({ symbol, aromatic: /^[a-z]/.test(symbol), index: atoms.length, depth, sp2: false });
      i = end < 0 ? smiles.length : end + 1;
      continue;
    }
    if (ch === "=") {
      double += 1;
      pendingDouble = true;
      i += 1;
      continue;
    }
    if (ch === "#") {
      triple += 1;
      i += 1;
      continue;
    }
    if (ch === "(") {
      pendingDouble = false;
      depth += 1;
      i += 1;
      continue;
    }
    if (ch === ")") {
      pendingDouble = false;
      depth = Math.max(0, depth - 1);
      i += 1;
      continue;
    }
    if (/\d/.test(ch)) {
      closures.push({ digit: ch, index: atoms.length - 1 });
      i += 1;
      continue;
    }
    if (/[A-Z]/.test(ch)) {
      const pair = ch + (smiles[i + 1] || "");
      const symbol = TWO_LETTER.has(pair) ? pair : ch;
      const sp2 = markDouble();
      atoms.push({ symbol, aromatic: false, index: atoms.length, depth, sp2 });
      i += symbol.length;
      continue;
    }
    if (/[a-z]/.test(ch)) {
      atoms.push({ symbol: ch, aromatic: true, index: atoms.length, depth, sp2: true });
      i += 1;
      continue;
    }
    i += 1;
  }
  return { atoms, ringSizes: pairRings(atoms, closures), triple, double };
}

/**
 * Размер кольца считаем по атомам основной цепи (depth 0): атомы в скобках —
 * это заместители, они в кольцо не входят. Для записи сахаров вида
 * `OC[C@H]1O[C@@H](O)...[C@H]1O` это даёт ровно 6.
 */
function pairRings(atoms: Token[], closures: Array<{ digit: string; index: number }>): number[] {
  const open = new Map<string, number>();
  const sizes: number[] = [];
  for (const closure of closures) {
    const first = open.get(closure.digit);
    if (first === undefined) {
      open.set(closure.digit, closure.index);
      continue;
    }
    const baseDepth = atoms[first]?.depth ?? 0;
    let size = 2; // оба замыкающих атома входят в кольцо
    for (let k = first + 1; k < closure.index; k += 1) {
      if ((atoms[k]?.depth ?? 0) <= baseDepth) size += 1;
    }
    sizes.push(size);
    open.delete(closure.digit);
  }
  return sizes;
}

export function inspectMolecule(input: ProjectionInput): MoleculeInfo {
  const name = (input.name || "").trim();
  const smiles = (input.smiles || "").trim();
  const text = `${name} ${smiles}`;
  const { atoms, ringSizes, triple, double } = smiles ? tokenizeSmiles(smiles) : { atoms: [], ringSizes: [], triple: 0, double: 0 };
  const carbonAtoms = atoms.filter((a) => a.symbol === "C" || a.symbol === "c");
  const carbons = carbonAtoms.length;
  const sp3Carbons = carbonAtoms.filter((a) => !a.aromatic && !a.sp2).length;
  const aromaticAtoms = atoms.filter((a) => a.aromatic).length;
  const namedAromatic = AROMATIC_NAME.test(text);
  const namedAlkyne = ALKYNE_NAME.test(text);
  const namedAlkene = ALKENE_NAME.test(text);
  const totalTriple = triple + (namedAlkyne ? 1 : 0);
  const totalDouble = double + (namedAlkene ? 1 : 0);
  const aromaticRing = aromaticAtoms >= 5;
  const explicit = Boolean(
    input.fischer?.centers?.length ||
      input.haworth?.ring?.length ||
      input.chair?.substituents?.length ||
      input.newman?.front ||
      input.sawhorse?.front,
  );
  return {
    known: Boolean(name || smiles),
    explicit,
    carbons,
    sp3Carbons,
    aromaticAtoms,
    tripleBonds: totalTriple,
    doubleBonds: totalDouble,
    ringSizes,
    aromaticOnly: aromaticRing || (namedAromatic && aromaticAtoms === 0 && carbons === 0),
  };
}

export interface Applicability {
  applies: boolean;
  note?: string;
}

const REFUSALS: Record<string, string> = {
  chain: "нужна sp³-цепь C–C",
  ring: "нужно неароматическое кольцо",
  sixRing: "нужно шестичленное кольцо (циклогексан)",
};

/**
 * `known === false` — данных нет, рисуем учебную схему по умолчанию.
 * `known === true` — решаем по фактам из названия/SMILES.
 */
export function projectionApplicability(kind: ProjectionKind, info: MoleculeInfo): Applicability {
  // нет данных — учебная схема; явная геометрия от пользователя сильнее эвристик
  if (!info.known || info.explicit) return { applies: true };
  const aromatic = info.aromaticOnly || (info.aromaticAtoms > 0 && info.aromaticAtoms >= info.carbons);
  switch (kind) {
    case "fischer":
      if (aromatic) return { applies: false, note: `Fischer: ароматическое кольцо — плоская π-система, стереоцепь не строится (${REFUSALS.chain}).` };
      if (info.carbons < 2) return { applies: false, note: `Fischer: один атом углерода — хирального центра нет (${REFUSALS.chain}).` };
      if (info.tripleBonds > 0) return { applies: false, note: `Fischer: тройная связь линейна, sp³-цепь не строится (${REFUSALS.chain}).` };
      if (info.sp3Carbons < 1) return { applies: false, note: `Fischer: все углероды sp²/ароматические — хирального центра нет (${REFUSALS.chain}).` };
      return { applies: true };
    case "newman":
    case "sawhorse":
      if (aromatic) return { applies: false, note: `${kind}: ароматическое кольцо — связи C–C не sp³, вдоль них смотреть нечего (${REFUSALS.chain}).` };
      if (info.tripleBonds > 0) return { applies: false, note: `${kind}: тройная связь — вращения вокруг неё нет (${REFUSALS.chain}).` };
      if (info.carbons < 2) return { applies: false, note: `${kind}: нужен фрагмент C–C (${REFUSALS.chain}).` };
      if (info.sp3Carbons < 2) return { applies: false, note: `${kind}: вдоль связи смотрят только sp³–sp³; здесь кратные связи (${REFUSALS.chain}).` };
      return { applies: true };
    case "chair":
      if (!info.ringSizes.includes(6)) {
        return { applies: false, note: `Кресло — конформер циклогексана: в молекуле нет шестичленного кольца (${REFUSALS.sixRing}).` };
      }
      if (aromatic) return { applies: false, note: `Кресло: ароматическое кольцо плоское, конформеров нет (${REFUSALS.ring}).` };
      return { applies: true };
    case "haworth":
      if (!info.ringSizes.some((size) => size === 5 || size === 6)) {
        return { applies: false, note: `Haworth — циклическая форма сахара: в молекуле нет пиранозного (6) или фуранозного (5) кольца (${REFUSALS.ring}).` };
      }
      if (aromatic) return { applies: false, note: `Haworth: ароматическое кольцо не является пиранозой (${REFUSALS.ring}).` };
      return { applies: true };
    default:
      return { applies: true };
  }
}
