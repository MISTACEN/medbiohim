/**
 * Разбор SMILES в брутто-формулу и молярную массу.
 *
 * Нужен, чтобы «конструктор формул» отвечал даже когда PubChem недоступен:
 * студент вводит структурную запись, а формула и масса считаются на месте.
 * Полноценный хемоинформатический разбор не нужен — только атомы и водороды
 * по обычным валентностям.
 */

const MASSES: Record<string, number> = {
  H: 1.008, He: 4.0026, Li: 6.94, Be: 9.0122, B: 10.81, C: 12.011, N: 14.007,
  O: 15.999, F: 18.998, Ne: 20.18, Na: 22.99, Mg: 24.305, Al: 26.982, Si: 28.085,
  P: 30.974, S: 32.06, Cl: 35.45, Ar: 39.948, K: 39.098, Ca: 40.078, Sc: 44.956,
  Ti: 47.867, V: 50.942, Cr: 51.996, Mn: 54.938, Fe: 55.845, Co: 58.933, Ni: 58.693,
  Cu: 63.546, Zn: 65.409, Ga: 69.723, Ge: 72.64, As: 74.922, Se: 78.96, Br: 79.904,
  Kr: 83.798, Rb: 85.468, Sr: 87.62, Y: 88.906, Zr: 91.224, Nb: 92.906, Mo: 95.94,
  Pd: 106.42, Ag: 107.87, Cd: 112.41, Sn: 118.71, Sb: 121.76, I: 126.9, Ba: 137.33, Pt: 195.08,
  Au: 196.97, Hg: 200.59, Pb: 207.2, Bi: 208.98,
};

/** Обычные валентности: по ним считаем водороды у атома без явного указания. */
const VALENCE: Record<string, number> = {
  B: 3, C: 4, N: 3, O: 2, Si: 4, P: 3, S: 2, F: 1, Cl: 1, Br: 1, I: 1,
};

export type FormulaResult = {
  formula: string;
  mass: number;
  atoms: Record<string, number>;
};

type Atom = {
  element: string;
  /** Ароматический атом: у него одна связь «полуторная», водородов меньше. */
  aromatic: boolean;
  /** Сколько связей уже занято (включая замыкания колец). */
  bonds: number;
  /** Водороды, указанные явно внутри квадратных скобок. */
  explicitHydrogens: number | null;
};

const upper = (ch: string) => ch >= "A" && ch <= "Z";
const lower = (ch: string) => ch >= "a" && ch <= "z";

/**
 * Атомы и водороды по SMILES. Поддержаны ветвления, кольца, ароматика,
 * кратные связи и квадратные скобки ([NH4+], [O-]).
 */
export function parseSmiles(smiles: string): FormulaResult {
  const text = String(smiles || "").replace(/\s+/g, "");
  const atoms: Atom[] = [];
  const ringOpen: Record<string, number> = {};
  let pendingBond = 1;
  let prev: number | null = null;
  /** После закрывающей скобки связь идёт от атома перед скобкой, а не от последнего. */
  const prevStack: Array<number | null> = [];

  const addAtom = (element: string, explicitHydrogens: number | null, aromatic = false) => {
    if (!MASSES[element]) return;
    atoms.push({ element, bonds: 0, explicitHydrogens, aromatic });
    const index = atoms.length - 1;
    if (prev != null) {
      atoms[prev].bonds += pendingBond;
      atoms[index].bonds += pendingBond;
    }
    prev = index;
    pendingBond = 1;
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (ch === "(") { prevStack.push(prev); continue; }
    if (ch === ")") { prev = prevStack.pop() ?? prev; pendingBond = 1; continue; }
    if (ch === ".") { prev = null; pendingBond = 1; continue; }
    if (ch === "=") { pendingBond = 2; continue; }
    if (ch === "#") { pendingBond = 3; continue; }
    if (ch === "-" || ch === "/" || ch === "\\" || ch === ":") { pendingBond = 1; continue; }

    if (ch >= "0" && ch <= "9") {
      const opened = ringOpen[ch];
      if (opened == null) {
        // Связь кольца займёт валентность, когда кольцо замкнётся.
        ringOpen[ch] = atoms.length - 1;
      } else {
        delete ringOpen[ch];
        if (prev != null) {
          atoms[opened].bonds += pendingBond;
          atoms[prev].bonds += pendingBond;
        }
        pendingBond = 1;
      }
      continue;
    }

    if (ch === "[") {
      const close = text.indexOf("]", i);
      const inner = close < 0 ? text.slice(i + 1) : text.slice(i + 1, close);
      i = close < 0 ? text.length : close;
      const elementMatch = inner.match(/^\d*([A-Z][a-z]?)/);
      const element = elementMatch ? elementMatch[1] : "C";
      const hydrogens = /H/.test(inner) ? Number((inner.match(/H(\d*)/) || [])[1] || 1) : 0;
      addAtom(element === "H" ? "H" : element, hydrogens);
      continue;
    }

    if (lower(ch)) {
      // Ароматический атом: c, n, o, s — кольцо занимает «полуторную» связь.
      addAtom(ch.toUpperCase(), null, true);
      continue;
    }

    if (upper(ch)) {
      let element = ch;
      // «Oc1…» — это кислород и ароматический углерод, а не элемент «Oc»:
      // двухбуквенный символ берём только когда он есть в таблице.
      if (i + 1 < text.length && lower(text[i + 1]) && MASSES[ch + text[i + 1]]) {
        element = ch + text[i + 1];
        i += 1;
      }
      addAtom(element, null);
      continue;
    }
  }

  const counts: Record<string, number> = {};
  for (const atom of atoms) {
    counts[atom.element] = (counts[atom.element] || 0) + 1;
    if (atom.explicitHydrogens != null) {
      if (atom.explicitHydrogens > 0) counts.H = (counts.H || 0) + atom.explicitHydrogens;
      continue;
    }
    // Ароматический углерод: три связи вместо четырёх, у n/o/s — две.
    const aromaticValence: Record<string, number> = { C: 3, N: 2, O: 2, S: 2 };
    const valence = atom.aromatic ? aromaticValence[atom.element] : VALENCE[atom.element];
    if (valence != null) {
      const hydrogens = Math.max(0, valence - atom.bonds);
      if (hydrogens > 0) counts.H = (counts.H || 0) + hydrogens;
    }
  }

  return { formula: formatFormula(counts), mass: molarMass(counts), atoms: counts };
}

/**
 * Порядок элементов как в химической записи (система Хилла): если углерод есть —
 * C, затем H, затем остальные по алфавиту; без углерода — строго по алфавиту
 * (поэтому Ca(OH)2 даёт CaH2O2, а не H2CaO2).
 */
export function formatFormula(atoms: Record<string, number>): string {
  const hasCarbon = (atoms.C || 0) > 0;
  const order = Object.keys(atoms).sort((a, b) => {
    if (hasCarbon) {
      if (a === "C") return -1;
      if (b === "C") return 1;
      if (a === "H") return -1;
      if (b === "H") return 1;
    }
    return a.localeCompare(b);
  });
  return order.map((element) => element + (atoms[element] > 1 ? atoms[element] : "")).join("");
}

export function molarMass(atoms: Record<string, number>): number {
  let total = 0;
  for (const [element, count] of Object.entries(atoms)) {
    const mass = MASSES[element];
    if (mass) total += mass * count;
  }
  return Math.round(total * 1000) / 1000;
}

/** Разбор записи вида C2H5OH, Ca(OH)2, C6H12O6. */
export function parseFormula(formula: string): FormulaResult {
  const text = String(formula || "").replace(/\s+/g, "");
  const counts: Record<string, number> = {};
  let i = 0;
  while (i < text.length) {
    if (text[i] === "(") {
      const close = text.indexOf(")", i);
      if (close < 0) break;
      const inner = parseFormula(text.slice(i + 1, close));
      const multiplier = (text.slice(close + 1).match(/^(\d+)/) || [])[1];
      const factor = multiplier ? Number(multiplier) : 1;
      for (const [element, count] of Object.entries(inner.atoms)) {
        counts[element] = (counts[element] || 0) + count * factor;
      }
      i = close + 1 + (multiplier ? multiplier.length : 0);
      continue;
    }
    const match = text.slice(i).match(/^([A-Z][a-z]?)(\d*)/);
    if (!match) { i += 1; continue; }
    counts[match[1]] = (counts[match[1]] || 0) + (match[2] ? Number(match[2]) : 1);
    i += match[0].length;
  }
  return { formula: formatFormula(counts), mass: molarMass(counts), atoms: counts };
}
