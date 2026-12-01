/**
 * Разбор SMILES в граф сопряжения — без RDKit.
 *
 * Вынесено из `conjugation.ts` (архитектурный лимит 600 строк на файл). Всё,
 * что нужно вызывающему, — `graphFromSmiles`; типы графа берутся из основного
 * модуля (`import type`, поэтому цикла во время выполнения нет).
 */
import type { ConjugationAtom, ConjugationGraph } from "./conjugation";

/* ------------------------------------------------------------------------- */
/* SMILES → граф без RDKit                                                    */
/* ------------------------------------------------------------------------- */

/**
 * Минимальный разбор SMILES: органический поднабор элементов, ароматические
 * строчные символы, связи `- = # :`, ветвления, замыкания колец, заряды и
 * водороды в квадратных скобках.
 *
 * Нужен ровно для одного: когда RDKit WASM не загрузился (офлайн, CDN закрыт,
 * старый браузер), экран не должен оставаться пустым. Геометрию и картинки
 * такой разбор не даёт, но граф для `analyzeConjugation` — даёт, поэтому
 * вердикт и список систем считаются и в текстовом режиме.
 *
 * Не поддерживается (возвращает null): `%nn`-замыкания сверх двух цифр,
 * стереометки вне скобок, полимеры/реакции, неизвестные символы.
 */
const ORGANIC_ATOMS = new Set(["B", "C", "N", "O", "P", "S", "F", "Cl", "Br", "I"]);
const LOWER_AROMATIC: Record<string, string> = { b: "B", c: "C", n: "N", o: "O", p: "P", s: "S" };
const VALENCE: Record<string, number> = { B: 3, C: 4, N: 3, O: 2, P: 3, S: 2, F: 1, Cl: 1, Br: 1, I: 1 };
const AROMATIC_VALENCE: Record<string, number> = { B: 3, C: 4, N: 3, O: 2, P: 3, S: 2 };

type RawAtom = { element: string; aromatic: boolean; charge: number; hydrogens: number | null };

/** Атом в квадратных скобках: `[N+]`, `[O-]`, `[nH]`, `[C@@H]`. */
function bracketAtom(content: string): RawAtom | null {
  const rest = content.replace(/^\d+/, "");
  const match = rest.match(/^([A-Z][a-z]?|[a-z])/);
  if (!match) return null;
  const symbol = match[0];
  const aromatic = /^[a-z]$/.test(symbol);
  const element = aromatic ? LOWER_AROMATIC[symbol] : symbol;
  if (!element) return null;

  const tail = rest.slice(symbol.length);
  const hMatch = tail.match(/H(\d*)/);
  const hydrogens = hMatch ? Number(hMatch[1] || 1) : 0;
  const plus = (tail.match(/\+/g) ?? []).length;
  const minus = (tail.match(/-/g) ?? []).length;
  let charge = 0;
  if (plus && !minus) charge = Number(tail.match(/\+(\d+)/)?.[1] ?? plus);
  else if (minus && !plus) charge = -Number(tail.match(/-(\d+)/)?.[1] ?? minus);

  return { element, aromatic, charge, hydrogens };
}

export function graphFromSmiles(input: string): ConjugationGraph | null {
  const text = typeof input === "string" ? input.trim() : "";
  if (!text || text.length > 500) return null;

  const atoms: RawAtom[] = [];
  const bonds: Array<{ a: number; b: number; order: number; aromatic: boolean }> = [];
  const openRings = new Map<string, { atom: number; order: number | null; aromatic: boolean | null }>();
  const branches: number[] = [];
  let current: number | null = null;
  let pendingOrder: number | null = null;
  let pendingAromatic: boolean | null = null;
  let pendingSingle = false;

  const resetPending = () => {
    pendingOrder = null;
    pendingAromatic = null;
    pendingSingle = false;
  };

  const addBond = (a: number, b: number): boolean => {
    if (a === b) return false;
    const bothAromatic = atoms[a].aromatic && atoms[b].aromatic;
    const aromatic = pendingAromatic ?? (pendingSingle ? false : bothAromatic);
    bonds.push({ a, b, order: pendingOrder ?? 1, aromatic: Boolean(aromatic) });
    resetPending();
    return true;
  };

  const pushAtom = (atom: RawAtom): void => {
    const index = atoms.length;
    atoms.push(atom);
    if (current != null) addBond(current, index);
    current = index;
  };

  const ringBond = (label: string): boolean => {
    if (current == null) return false;
    const atom = current;
    const opened = openRings.get(label);
    if (!opened) {
      openRings.set(label, {
        atom,
        order: pendingOrder,
        aromatic: pendingAromatic ?? (pendingSingle ? false : null),
      });
      resetPending();
      return true;
    }
    openRings.delete(label);
    if (pendingOrder == null) pendingOrder = opened.order;
    if (pendingAromatic == null && !pendingSingle) pendingAromatic = opened.aromatic;
    return addBond(opened.atom, atom);
  };

  let i = 0;
  while (i < text.length) {
    const ch = text[i];

    if (ch === "-" || ch === "/" || ch === "\\") {
      pendingOrder = 1;
      pendingSingle = true;
      i += 1;
      continue;
    }
    if (ch === "=") {
      pendingOrder = 2;
      i += 1;
      continue;
    }
    if (ch === "#") {
      pendingOrder = 3;
      i += 1;
      continue;
    }
    if (ch === ":") {
      pendingAromatic = true;
      i += 1;
      continue;
    }
    if (ch === "(") {
      if (current == null) return null;
      branches.push(current);
      i += 1;
      continue;
    }
    if (ch === ")") {
      const previous = branches.pop();
      if (previous == null) return null;
      current = previous;
      i += 1;
      continue;
    }
    if (ch === ".") {
      current = null;
      resetPending();
      i += 1;
      continue;
    }
    if (ch >= "0" && ch <= "9") {
      if (!ringBond(ch)) return null;
      i += 1;
      continue;
    }
    if (ch === "%") {
      const label = text.slice(i + 1, i + 3);
      if (!/^\d{2}$/.test(label) || !ringBond(label)) return null;
      i += 3;
      continue;
    }
    if (ch === "[") {
      const end = text.indexOf("]", i);
      if (end < 0) return null;
      const atom = bracketAtom(text.slice(i + 1, end));
      if (!atom) return null;
      pushAtom(atom);
      i = end + 1;
      continue;
    }
    if (/[A-Za-z]/.test(ch)) {
      const pair = text.slice(i, i + 2);
      let symbol: string;
      if (ORGANIC_ATOMS.has(pair)) {
        symbol = pair;
        i += 2;
      } else if (ORGANIC_ATOMS.has(ch)) {
        symbol = ch;
        i += 1;
      } else if (LOWER_AROMATIC[ch]) {
        symbol = ch;
        i += 1;
      } else {
        return null;
      }
      const aromatic = Boolean(LOWER_AROMATIC[symbol]);
      pushAtom({
        element: aromatic ? LOWER_AROMATIC[symbol] : symbol,
        aromatic,
        charge: 0,
        hydrogens: null,
      });
      continue;
    }
    return null;
  }

  if (branches.length || openRings.size || !atoms.length) return null;

  // Водороды: у скобочного атома они заданы явно, у остальных считаем по валентности.
  // Ароматическую связь считаем полуторной — тогда у бензольного углерода ровно 1 H.
  const sums = new Array<number>(atoms.length).fill(0);
  for (const bond of bonds) {
    const weight = bond.aromatic ? 1.5 : bond.order;
    sums[bond.a] += weight;
    sums[bond.b] += weight;
  }

  const graphAtoms: ConjugationAtom[] = atoms.map((atom, index) => {
    const target = atom.aromatic
      ? AROMATIC_VALENCE[atom.element] ?? 2
      : atom.element === "N" && atom.charge > 0
        ? 4
        : VALENCE[atom.element] ?? Math.ceil(sums[index]);
    const hydrogens = atom.hydrogens != null ? atom.hydrogens : Math.max(0, Math.round(target - sums[index]));
    return { element: atom.element, charge: atom.charge, aromatic: atom.aromatic, hydrogens };
  });

  return {
    atoms: graphAtoms,
    bonds: bonds.map((bond) => ({ a: bond.a, b: bond.b, order: bond.order, aromatic: bond.aromatic })),
  };
}
