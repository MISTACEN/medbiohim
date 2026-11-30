/**
 * Структура, собранная руками на сетке: атомы и связи.
 *
 * Зачем свой модуль: в конструкторе студент ставит атомы по клеткам и соединяет
 * их связями. Из этой схемы нужно получить брутто-формулу, массу и SMILES,
 * чтобы дальше работали рендер и поиск названия. Ничего внешнего здесь нет —
 * только граф.
 */

export type GraphAtom = { id: string; element: string };
export type GraphBond = { a: string; b: string; order: number };

const MASSES: Record<string, number> = {
  H: 1.008, C: 12.011, N: 14.007, O: 15.999, F: 18.998, Na: 22.99, Mg: 24.305,
  P: 30.974, S: 32.06, Cl: 35.45, K: 39.098, Ca: 40.078, Fe: 55.845, Br: 79.904,
  I: 126.9,
};

/** Обычные валентности для подсчёта водородов. */
const VALENCE: Record<string, number> = {
  H: 1, C: 4, N: 3, O: 2, F: 1, Cl: 1, Br: 1, I: 1, P: 3, S: 2,
};

export function formatFormula(counts: Record<string, number>): string {
  const hasCarbon = (counts.C || 0) > 0;
  const order = Object.keys(counts).sort((a, b) => {
    if (hasCarbon) {
      if (a === "C") return -1;
      if (b === "C") return 1;
      if (a === "H") return -1;
      if (b === "H") return 1;
    }
    return a.localeCompare(b);
  });
  return order.map((element) => element + (counts[element] > 1 ? counts[element] : "")).join("");
}

export type GraphFormula = {
  formula: string;
  mass: number;
  counts: Record<string, number>;
  hydrogens: number;
};

/** Формула и масса по схеме: атомы + водороды по свободным валентностям. */
export function formulaFromGraph(atoms: GraphAtom[], bonds: GraphBond[]): GraphFormula {
  const used = new Map<string, number>();
  // Связь, ведущая в удалённый атом, не должна менять валентность: иначе у
  // циклогексана после «Очистить» появлялось C6H11 вместо C6H12.
  const known = new Set(atoms.map((atom) => atom.id));
  for (const bond of bonds) {
    if (!known.has(bond.a) || !known.has(bond.b)) continue;
    used.set(bond.a, (used.get(bond.a) || 0) + bond.order);
    used.set(bond.b, (used.get(bond.b) || 0) + bond.order);
  }
  const counts: Record<string, number> = {};
  let hydrogens = 0;
  for (const atom of atoms) {
    counts[atom.element] = (counts[atom.element] || 0) + 1;
    const valence = VALENCE[atom.element];
    if (valence == null) continue;
    const free = Math.max(0, valence - (used.get(atom.id) || 0));
    if (free > 0) hydrogens += free;
  }
  if (hydrogens > 0) counts.H = (counts.H || 0) + hydrogens;
  let mass = 0;
  for (const [element, count] of Object.entries(counts)) {
    mass += (MASSES[element] || 0) * count;
  }
  return {
    formula: formatFormula(counts),
    mass: Math.round(mass * 1000) / 1000,
    counts,
    hydrogens,
  };
}

const BOND_SYMBOL: Record<number, string> = { 1: "", 2: "=", 3: "#" };
const RING_DIGITS = "123456789";

/**
 * SMILES из схемы: обход в глубину, ветвления в скобках, замыкания колец
 * цифрами. Порядок атомов — как в схеме; стартуем с углерода, если он есть.
 */
export function graphToSmiles(atoms: GraphAtom[], bonds: GraphBond[]): string {
  if (!atoms.length) return "";
  const byId = new Map(atoms.map((atom) => [atom.id, atom]));
  const adjacency = new Map<string, Array<{ to: string; order: number; id: string }>>();
  for (const atom of atoms) adjacency.set(atom.id, []);
  bonds.forEach((bond, index) => {
    if (!byId.has(bond.a) || !byId.has(bond.b)) return;
    const id = `e${index}`;
    adjacency.get(bond.a)?.push({ to: bond.b, order: bond.order, id });
    adjacency.get(bond.b)?.push({ to: bond.a, order: bond.order, id });
  });

  const start = atoms.find((atom) => atom.element === "C") || atoms[0];
  const visited = new Set<string>();
  const parentEdge = new Map<string, string>();
  const chords: Array<{ id: string; a: string; b: string }> = [];
  const treeEdges = new Set<string>();

  // 1) дерево обхода в глубину
  const walk = (id: string, fromEdge: string | null) => {
    visited.add(id);
    for (const edge of adjacency.get(id) || []) {
      if (edge.id === fromEdge) continue;
      if (!visited.has(edge.to)) {
        treeEdges.add(edge.id);
        parentEdge.set(edge.to, edge.id);
        walk(edge.to, edge.id);
      } else if (treeEdges.has(edge.id) === false && !chords.some((chord) => chord.id === edge.id)) {
        // ребро к уже посещённому атому — замыкание кольца
        chords.push({ id: edge.id, a: id, b: edge.to });
      }
    }
  };
  walk(start.id, null);

  // 2) цифры замыканий: каждая — по одному разу на каждом конце
  const ringAt = new Map<string, string[]>();
  chords.forEach((chord, index) => {
    const digit = RING_DIGITS[index];
    if (!digit) return;
    ringAt.set(chord.a, [...(ringAt.get(chord.a) || []), digit]);
    ringAt.set(chord.b, [...(ringAt.get(chord.b) || []), digit]);
  });

  const edgeOrder = new Map<string, number>();
  for (const bond of bonds) {
    edgeOrder.set(`${bond.a}|${bond.b}`, bond.order);
    edgeOrder.set(`${bond.b}|${bond.a}`, bond.order);
  }

  // 3) вывод
  const emit = (id: string, fromEdge: string | null): string => {
    const atom = byId.get(id);
    if (!atom) return "";
    let text = atom.element;
    for (const digit of ringAt.get(id) || []) text += digit;

    const children = (adjacency.get(id) || []).filter(
      (edge) => edge.id !== fromEdge && treeEdges.has(edge.id),
    );
    children.forEach((edge, index) => {
      const order = edgeOrder.get(`${id}|${edge.to}`) || edge.order || 1;
      const prefix = BOND_SYMBOL[order] ?? "";
      const part = prefix + emit(edge.to, edge.id);
      text += index === children.length - 1 ? part : `(${part})`;
    });
    return text;
  };

  return emit(start.id, null);
}
