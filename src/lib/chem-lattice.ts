/**
 * Схема молекулы, собранная на решётке: атомы в узлах, связи между соседями.
 *
 * Модель повторяет подход графического редактора acetyl.ru: узлы решётки
 * отстоят друг от друга на клетку, атомы стоят в узлах, связь возможна к любому
 * из восьми соседей. Диагональные связи дают настоящий шестиугольник, а не
 * прямоугольник, — поэтому бензол рисуется так, как его рисуют на бумаге.
 */

export type LatticeAtom = { id: string; element: string; r: number; c: number };
export type LatticeBond = { a: string; b: string; order: number };

export const keyOf = (r: number, c: number) => `${r}:${c}`;
export const parseKey = (id: string) => {
  const [r, c] = id.split(":").map(Number);
  return { r, c };
};

const OFFSETS = [
  [0, 1], [1, 0], [1, 1], [1, -1],
];

/** Соседи по решётке: по горизонтали, вертикали и обеим диагоналям. */
export function areNeighbours(a: string, b: string): boolean {
  const first = parseKey(a);
  const second = parseKey(b);
  const dr = Math.abs(first.r - second.r);
  const dc = Math.abs(first.c - second.c);
  if (dr === 0 && dc === 0) return false;
  return dr <= 1 && dc <= 1;
}

export function canBond(a: string, b: string, atoms: LatticeAtom[]): boolean {
  if (!areNeighbours(a, b)) return false;
  const ids = new Set(atoms.map((atom) => atom.id));
  return ids.has(a) && ids.has(b);
}

/** Все узлы-соседи данного, в пределах поля. */
export function neighbourNodes(id: string, rows: number, cols: number): string[] {
  const { r, c } = parseKey(id);
  const out: string[] = [];
  for (const [dr, dc] of OFFSETS) {
    for (const sign of [1, -1]) {
      const nr = r + dr * sign;
      const nc = c + dc * sign;
      if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue;
      if (nr === r && nc === c) continue;
      const candidate = keyOf(nr, nc);
      if (!out.includes(candidate)) out.push(candidate);
    }
  }
  return out;
}

/** Смещение для повторяющихся фрагментов: шаблоны колец и групп. */
export type Fragment = { atoms: Array<{ r: number; c: number; element: string }>; bonds: Array<[number, number, number]> };

export const FRAGMENTS: Record<string, Fragment> = {
  "Бензол": {
    // Правильный шестиугольник: две горизонтальные связи и четыре диагональные.
    atoms: [
      { r: 0, c: 1, element: "C" },
      { r: 0, c: 2, element: "C" },
      { r: 1, c: 3, element: "C" },
      { r: 2, c: 2, element: "C" },
      { r: 2, c: 1, element: "C" },
      { r: 1, c: 0, element: "C" },
    ],
    bonds: [[0, 1, 2], [1, 2, 1], [2, 3, 2], [3, 4, 1], [4, 5, 2], [5, 0, 1]],
  },
  "Циклопропан": {
    atoms: [
      { r: 0, c: 0, element: "C" },
      { r: 1, c: 1, element: "C" },
      { r: 2, c: 0, element: "C" },
    ],
    bonds: [[0, 1, 1], [1, 2, 1], [2, 0, 1]],
  },
  "Циклопентан": {
    atoms: [
      { r: 0, c: 1, element: "C" },
      { r: 0, c: 2, element: "C" },
      { r: 1, c: 3, element: "C" },
      { r: 2, c: 2, element: "C" },
      { r: 2, c: 1, element: "C" },
    ],
    bonds: [[0, 1, 1], [1, 2, 1], [2, 3, 1], [3, 4, 1], [4, 0, 1]],
  },
  "Циклогексан": {
    atoms: [
      { r: 0, c: 1, element: "C" },
      { r: 0, c: 2, element: "C" },
      { r: 1, c: 3, element: "C" },
      { r: 2, c: 2, element: "C" },
      { r: 2, c: 1, element: "C" },
      { r: 1, c: 0, element: "C" },
    ],
    bonds: [[0, 1, 1], [1, 2, 1], [2, 3, 1], [3, 4, 1], [4, 5, 1], [5, 0, 1]],
  },
  "Карбоксил (COOH)": {
    atoms: [
      { r: 0, c: 0, element: "C" },
      { r: 0, c: 1, element: "O" },
      { r: 1, c: 1, element: "O" },
    ],
    bonds: [[0, 1, 2], [0, 2, 1]],
  },
  "Альдегид (CHO)": {
    atoms: [
      { r: 0, c: 0, element: "C" },
      { r: 0, c: 1, element: "O" },
    ],
    bonds: [[0, 1, 2]],
  },
  "Гидроксил (OH)": {
    atoms: [{ r: 0, c: 1, element: "O" }],
    bonds: [],
  },
  "Аминогруппа (NH2)": {
    atoms: [{ r: 0, c: 1, element: "N" }],
    bonds: [],
  },
  "Нитрогруппа (NO2)": {
    atoms: [
      { r: 0, c: 0, element: "N" },
      { r: 0, c: 1, element: "O" },
      { r: 1, c: 1, element: "O" },
    ],
    bonds: [[0, 1, 2], [0, 2, 1]],
  },
};

/** Куда можно вставить фрагмент: ищем свободное место, начиная с указанного узла. */
export function placeFragment(
  fragment: Fragment,
  origin: { r: number; c: number },
  rows: number,
  cols: number,
  occupied: Set<string>,
): LatticeAtom[] | null {
  for (let dr = 0; dr < rows; dr += 1) {
    for (let dc = 0; dc < cols; dc += 1) {
      const r0 = origin.r + dr;
      const c0 = origin.c + dc;
      const fits = fragment.atoms.every((atom) => {
        const r = r0 + atom.r;
        const c = c0 + atom.c;
        return r >= 0 && c >= 0 && r < rows && c < cols && !occupied.has(keyOf(r, c));
      });
      if (!fits) continue;
      return fragment.atoms.map((atom) => ({
        id: keyOf(r0 + atom.r, c0 + atom.c),
        element: atom.element,
        r: r0 + atom.r,
        c: c0 + atom.c,
      }));
    }
  }
  return null;
}
