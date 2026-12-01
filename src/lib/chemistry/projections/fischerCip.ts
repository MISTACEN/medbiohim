/**
 * R/S для центра в проекции Фишера — по правилам CIP, а не «на глаз».
 *
 * Лиганд описывается деревом атомов (atomic number + потомки). Сравнение —
 * посферно: сначала атомы, непосредственно связанные с центром, затем
 * следующие за ними. Если сравнение не разрешается (равные ветви), возвращаем
 * null: честнее показать «?», чем выдумать конфигурацию.
 */

export interface CipNode {
  /** Атомный номер атома, которым лиганд присоединён к центру. */
  z: number;
  children: CipNode[];
}

export type FischerSide = "top" | "right" | "bottom" | "left";

export type FischerCenters = Record<FischerSide, CipNode | null>;

const node = (z: number, children: CipNode[] = []): CipNode => ({ z, children });
const H = () => node(1);
const OH = () => node(8, [H()]);

/** Уровни «фронта»: сначала все атомы уровня, потом их дети. */
function levels(root: CipNode): number[][] {
  const out: number[][] = [];
  let frontier: CipNode[] = [root];
  while (frontier.length) {
    out.push(frontier.map((x) => x.z).sort((a, b) => b - a));
    frontier = frontier.flatMap((x) => x.children);
  }
  return out;
}

/** > 0 — `a` старше `b`, < 0 — младше, 0 — неразличимо. */
export function compareCip(a: CipNode, b: CipNode): number {
  const la = levels(a);
  const lb = levels(b);
  for (let i = 0; i < Math.max(la.length, lb.length); i += 1) {
    const xa = la[i] ?? [];
    const xb = lb[i] ?? [];
    for (let j = 0; j < Math.max(xa.length, xb.length); j += 1) {
      const va = xa[j] ?? 0;
      const vb = xb[j] ?? 0;
      if (va !== vb) return va - vb;
    }
  }
  return 0;
}

/** Экранные позиции четырёх связей Фишера (y направлен вниз). */
const POS: Record<FischerSide, readonly [number, number]> = {
  top: [0, -1],
  right: [1, 0],
  bottom: [0, 1],
  left: [-1, 0],
};

/**
 * R/S по проекции Фишера.
 * Горизонтальные связи направлены к наблюдателю, вертикальные — от него.
 * Если младший лиганд (4) стоит горизонтально, направление обхода инвертируется.
 */
export function assignFischerRS(c: FischerCenters): "R" | "S" | null {
  const sides: FischerSide[] = ["top", "right", "bottom", "left"];
  const known = sides.filter((s) => c[s]);
  if (known.length !== 4) return null;

  const ranked = [...sides].sort((a, b) => compareCip(c[b] as CipNode, c[a] as CipNode));
  for (let i = 1; i < ranked.length; i += 1) {
    if (compareCip(c[ranked[i - 1]] as CipNode, c[ranked[i]] as CipNode) === 0) return null;
  }

  const [first, second, third, fourth] = ranked;
  const p1 = POS[first];
  const p2 = POS[second];
  const p3 = POS[third];
  const cross = (p2[0] - p1[0]) * (p3[1] - p1[1]) - (p2[1] - p1[1]) * (p3[0] - p1[0]);
  if (cross === 0) return null;
  const clockwise = cross > 0; // экранная система координат: y вниз
  const inverted = fourth === "left" || fourth === "right";
  return clockwise !== inverted ? "R" : "S";
}

/** Лиганды, которые умеем ранжировать без разбора всей молекулы. */
export function ligand(label: string): CipNode | null {
  const key = label
    .replace(/[₀-₉]/g, (d) => String("₀₁₂₃₄₅₆₇₈₉".indexOf(d)))
    .replace(/[·*]/g, "")
    .trim();
  switch (key.toUpperCase()) {
    case "H":
      return H();
    case "OH":
    case "HO":
      return OH();
    case "OCH3":
    case "OME":
      return node(8, [node(6, [H(), H(), H()])]);
    case "NH2":
      return node(7, [H(), H()]);
    case "SH":
      return node(16, [H()]);
    case "F":
      return node(9);
    case "CL":
      return node(17);
    case "BR":
      return node(35);
    case "I":
      return node(53);
    case "CH3":
    case "ME":
      return node(6, [H(), H(), H()]);
    case "CH2OH":
      return node(6, [OH(), H(), H()]);
    case "CHO":
      return node(6, [node(8, [H()]), node(8), H()]);
    case "COOH":
      return node(6, [node(8), node(8), node(8, [H()])]);
    default:
      return null;
  }
}

/**
 * Углеродная цепь гексозы в одну сторону от центра: C1 (CHO) … C6 (CH2OH).
 * Ветвь, ведущая обратно к центру, не включается — иначе дерево зациклится.
 */
export function hexoseChain(carbon: number, step: 1 | -1, limit: number): CipNode {
  if (carbon <= 0 || carbon >= 7) return node(6, [H(), H(), H()]);
  if (carbon === 1) return node(6, [node(8, [H()]), node(8), H()]); // CHO
  if (carbon === 6) return node(6, [OH(), H(), H()]); // CH2OH
  const children: CipNode[] = [OH(), H()];
  const next = carbon + step;
  if (step > 0 ? next <= limit : next >= limit) children.push(hexoseChain(next, step, limit));
  return node(6, children);
}
