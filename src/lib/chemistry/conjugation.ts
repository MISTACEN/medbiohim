/**
 * Сопряжение: где именно перекрываются орбитали.
 *
 * Задание «найдите сопряжение» студент видит как строки CH₂=CH–OCH₃ и не может
 * представить, что с чем перекрывается. Модуль разбирает граф молекулы и
 * возвращает готовые к подсветке группы атомов и связей — без RDKit, без DOM и
 * без WASM, поэтому его можно тестировать на ручных графах.
 *
 * Правила (учебные, органическая химия для непрофильных направлений):
 * - π-связь — кратная связь (порядок ≥ 2), ароматическое кольцо считается
 *   отдельным видом «ароматическая система»;
 * - π,π-сопряжение — две π-связи, соединённые ровно одной σ-связью;
 * - p,π-сопряжение — нейтральный O/N/S со неподелённой парой (степень 2 или 3),
 *   сам не участвующий в кратной связи, стоит рядом с sp²-атомом π-связи.
 *
 * Карбоновая кислота — отдельная оговорка. Перекрывание пары OH с C=O того же
 * карбоксила считают локальным резонансом карбоксильной группы, а не
 * сопряжением, поэтому отдельной p,π-системой оно не выводится. Но в
 * α,β-ненасыщенной кислоте (C=C–C(=O)OH) этот карбонил уже входит в π,π-цепочку,
 * и тогда пара OH действительно уходит в общую π-систему — такая p,π-система
 * показывается. Без этой оговорки уксусная и ацетоуксусная кислоты выглядели бы
 * «сопряжёнными», чего в задании нет.
 */

export type ConjugationSystemType = "pi-pi" | "p-pi" | "aromatic";

export type ConjugationAtom = {
  /** Химический символ: C, N, O, S, Cl… */
  element: string;
  /** Формальный заряд; донором считается только нейтральный атом. */
  charge?: number;
  /** Атом входит в ароматическое кольцо. */
  aromatic?: boolean;
  /** Сколько водородов при атоме: степень = σ-соседи + hydrogens. */
  hydrogens?: number;
  /** Явная степень, если в графе водороды уже посчитаны в связях. */
  degree?: number;
};

export type ConjugationBond = {
  /** Индекс первого атома. */
  a: number;
  /** Индекс второго атома. */
  b: number;
  /** Порядок связи: 1, 2 или 3. */
  order: number;
  /** Связь ароматического кольца (в графе RDKit порядок при этом кекулевский). */
  aromatic?: boolean;
};

export type ConjugationGraph = {
  atoms: ConjugationAtom[];
  bonds: ConjugationBond[];
};

export type ConjugationSystem = {
  type: ConjugationSystemType;
  /** Атомы системы — их и подсвечиваем. */
  atomIdx: number[];
  /** Связи системы. */
  bondIdx: number[];
  /** Короткая запись: «C=C–C=O», «O–C=C», «Ароматическая система (6 атомов)». */
  label: string;
  /** Почему это сопряжение — текст для студента. */
  why: string;
  /** У p,π-системы: атом-донор с неподелённой парой. */
  donorIdx?: number;
  /** У p,π-системы: σ-связь донора с sp²-атомом (её не подсвечиваем как π). */
  donorBondIdx?: number;
};

export type ConjugationVerdict = "p-pi" | "pi-pi" | "both" | "aromatic" | "none";

export type ConjugationResult = {
  systems: ConjugationSystem[];
  verdict: ConjugationVerdict;
  /** Кето-форма β-дикарбонила: сопряжения нет, но в еноле оно появляется. */
  enolNote?: string;
};

const DONOR_ELEMENTS = new Set(["O", "N", "S"]);

/** Названия элементов для «почему» — студенту читать, а не разбирать символы. */
const ELEMENT_RU: Record<string, string> = {
  O: "кислорода",
  N: "азота",
  S: "серы",
};

const Z_ELEMENTS: Record<number, string> = {
  1: "H",
  5: "B",
  6: "C",
  7: "N",
  8: "O",
  9: "F",
  14: "Si",
  15: "P",
  16: "S",
  17: "Cl",
  35: "Br",
  53: "I",
};

type NormAtom = {
  element: string;
  charge: number;
  aromatic: boolean;
  degree: number;
};

type NormBond = {
  index: number;
  a: number;
  b: number;
  order: number;
  aromatic: boolean;
  /** Кратная неароматическая связь — то, что в задании считают π-связью. */
  multiple: boolean;
};

function bondSymbol(order: number): string {
  if (order >= 3) return "≡";
  if (order === 2) return "=";
  return "–";
}

function other(bond: NormBond, atom: number): number {
  return bond.a === atom ? bond.b : bond.a;
}

/** Нормализация: степени, ароматичность, списки инцидентных связей. */
function normalize(graph: ConjugationGraph) {
  const rawAtoms = Array.isArray(graph.atoms) ? graph.atoms : [];
  const rawBonds = Array.isArray(graph.bonds) ? graph.bonds : [];

  const bonds: NormBond[] = [];
  const incidentRaw: number[][] = rawAtoms.map(() => []);
  rawBonds.forEach((bond) => {
    if (!bond) return;
    const a = Number(bond.a);
    const b = Number(bond.b);
    if (!Number.isInteger(a) || !Number.isInteger(b)) return;
    if (a < 0 || b < 0 || a >= rawAtoms.length || b >= rawAtoms.length || a === b) return;
    const order = Number(bond.order) || 1;
    const aromatic = Boolean(bond.aromatic);
    const normalized: NormBond = { index: bonds.length, a, b, order, aromatic, multiple: !aromatic && order >= 2 };
    bonds.push(normalized);
    incidentRaw[a].push(normalized.index);
    incidentRaw[b].push(normalized.index);
  });

  // Атом ароматичен, если это сказал разбор RDKit или если он в ароматической связи.
  const aromaticFromBonds = new Set<number>();
  for (const bond of bonds) {
    if (!bond.aromatic) continue;
    aromaticFromBonds.add(bond.a);
    aromaticFromBonds.add(bond.b);
  }

  const atoms: NormAtom[] = rawAtoms.map((atom, index) => {
    const heavyDegree = incidentRaw[index].length;
    const degree = atom.degree != null ? Number(atom.degree) : heavyDegree + (Number(atom.hydrogens) || 0);
    return {
      element: String(atom.element || "C"),
      charge: Number(atom.charge) || 0,
      aromatic: Boolean(atom.aromatic) || aromaticFromBonds.has(index),
      degree,
    };
  });

  const incident: NormBond[][] = incidentRaw.map((list) => list.map((index) => bonds[index]));
  return { atoms, bonds, incident };
}

/** Связи компоненты связности по заданному множеству атомов. */
function componentOf(atoms: NormAtom[], bonds: NormBond[], start: number, inSet: Set<number>): number[] {
  const seen = new Set<number>([start]);
  const queue = [start];
  while (queue.length) {
    const current = queue.shift() as number;
    for (const bond of bonds) {
      if (!inSet.has(bond.a) || !inSet.has(bond.b)) continue;
      if (bond.a !== current && bond.b !== current) continue;
      const next = bond.a === current ? bond.b : bond.a;
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return [...seen].sort((left, right) => left - right);
}

/** Карбоксильный углерод: C(=O)–O, где кислород односвязный донор. */
function isCarboxylCarbon(atomIndex: number, atoms: NormAtom[], incident: NormBond[][]): boolean {
  if (atoms[atomIndex]?.element !== "C") return false;
  const bonds = incident[atomIndex] ?? [];
  const doubleToO = bonds.some((bond) => bond.order === 2 && atoms[other(bond, atomIndex)]?.element === "O");
  if (!doubleToO) return false;
  return bonds.some((bond) => {
    if (bond.order !== 1 || bond.aromatic) return false;
    const neighborIndex = other(bond, atomIndex);
    const neighbor = atoms[neighborIndex];
    return neighbor?.element === "O" && neighbor.degree === 2 && (incident[neighborIndex] ?? []).every((item) => item.order === 1);
  });
}

/** β-дикарбонил: два карбонила через один sp³-углерод (CH₂). */
function hasBetaDicarbonyl(atoms: NormAtom[], bonds: NormBond[], incident: NormBond[][]): boolean {
  const carbonyls: number[] = [];
  atoms.forEach((atom, index) => {
    if (atom.element !== "C") return;
    const hasCarbonyl = (incident[index] ?? []).some(
      (bond) => bond.order === 2 && atoms[other(bond, index)]?.element === "O",
    );
    if (hasCarbonyl) carbonyls.push(index);
  });
  if (carbonyls.length < 2) return false;

  for (let i = 0; i < carbonyls.length; i += 1) {
    for (let j = i + 1; j < carbonyls.length; j += 1) {
      const first = carbonyls[i];
      const second = carbonyls[j];
      for (const bridge of incident[first] ?? []) {
        if (bridge.order !== 1 || bridge.aromatic) continue;
        const middle = other(bridge, first);
        if (middle === second) continue;
        const middleAtom = atoms[middle];
        if (!middleAtom || middleAtom.element !== "C" || middleAtom.degree !== 4) continue;
        const linksToSecond = (incident[middle] ?? []).some((bond) => bond.order === 1 && other(bond, middle) === second);
        if (linksToSecond) return true;
      }
    }
  }
  return false;
}

/**
 * Граф → системы сопряжения. Чистая функция: тот же вход всегда даёт тот же
 * выход, никаких обращений к RDKit и DOM.
 */
export function analyzeConjugation(graph: ConjugationGraph): ConjugationResult {
  const { atoms, bonds, incident } = normalize(graph ?? { atoms: [], bonds: [] });
  const systems: ConjugationSystem[] = [];

  // 1. Ароматические системы: отдельный вид, кекулёвские двойные связи кольца
  //    не считаем обычными π-связями, иначе бензол давал бы ложное π,π.
  const aromaticAtoms = new Set<number>();
  atoms.forEach((atom, index) => {
    if (atom.aromatic) aromaticAtoms.add(index);
  });
  const seenAromatic = new Set<number>();
  for (const start of [...aromaticAtoms].sort((a, b) => a - b)) {
    if (seenAromatic.has(start)) continue;
    const component = componentOf(atoms, bonds, start, aromaticAtoms);
    component.forEach((index) => seenAromatic.add(index));
    if (component.length < 3) continue;
    const ringBonds = bonds.filter(
      (bond) => bond.aromatic && aromaticAtoms.has(bond.a) && aromaticAtoms.has(bond.b),
    );
    systems.push({
      type: "aromatic",
      atomIdx: component,
      bondIdx: ringBonds.map((bond) => bond.index),
      label: `Ароматическая система (${component.length} атомов)`,
      why: "Замкнутое кольцо p-орбиталей: π-электроны распределены по всем атомам кольца, отдельные двойные связи здесь не «переключаются».",
    });
  }

  // 2. π,π-сопряжение: две π-связи и ровно одна σ-связь между ними.
  const piBonds = bonds.filter((bond) => bond.multiple);
  for (let i = 0; i < piBonds.length; i += 1) {
    for (let j = i + 1; j < piBonds.length; j += 1) {
      const first = piBonds[i];
      const second = piBonds[j];
      const endsFirst = [first.a, first.b];
      const endsSecond = [second.a, second.b];
      const links = bonds.filter(
        (bond) =>
          bond.order === 1 &&
          !bond.aromatic &&
          ((endsFirst.includes(bond.a) && endsSecond.includes(bond.b)) ||
            (endsFirst.includes(bond.b) && endsSecond.includes(bond.a))),
      );
      // Ровно одна σ-связь: две связи означают цикл и уже другое сопряжение (ароматическое).
      if (links.length !== 1) continue;
      const link = links[0];
      // Связь могла быть записана в любом направлении: определяем, какой её
      // конец принадлежит первой π-связи, а какой — второй.
      const nearFirst = endsFirst.includes(link.a) ? link.a : link.b;
      const nearSecond = nearFirst === link.a ? link.b : link.a;
      const farFirst = other(first, nearFirst);
      const farSecond = other(second, nearSecond);
      const label = `${atoms[farFirst].element}${bondSymbol(first.order)}${atoms[nearFirst].element}–${atoms[nearSecond].element}${bondSymbol(second.order)}${atoms[farSecond].element}`;
      systems.push({
        type: "pi-pi",
        atomIdx: [farFirst, nearFirst, nearSecond, farSecond],
        bondIdx: [first.index, link.index, second.index],
        label,
        why: "Две π-связи разделяет ровно одна σ-связь: p-орбитали всех четырёх атомов лежат в одной плоскости и перекрываются бок о бок по всей цепочке.",
      });
    }
  }

  const piSystemAtoms = new Set<number>();
  for (const system of systems) {
    if (system.type !== "pi-pi") continue;
    system.atomIdx.forEach((index) => piSystemAtoms.add(index));
  }

  // 3. p,π-сопряжение: неподелённая пара соседнего гетероатома уходит в π-связь.
  for (let donor = 0; donor < atoms.length; donor += 1) {
    const atom = atoms[donor];
    if (!DONOR_ELEMENTS.has(atom.element)) continue;
    if (atom.charge !== 0 || atom.aromatic) continue;
    if (atom.degree < 2 || atom.degree > 3) continue;
    const donorBonds = incident[donor] ?? [];
    if (donorBonds.some((bond) => bond.order !== 1)) continue; // сам в кратной связи — не донор
    const ru = ELEMENT_RU[atom.element] ?? atom.element;

    for (const donorBond of donorBonds) {
      if (donorBond.aromatic) continue;
      const acceptor = other(donorBond, donor);
      const acceptorAtom = atoms[acceptor];
      if (!acceptorAtom) continue;

      if (acceptorAtom.aromatic) {
        systems.push({
          type: "p-pi",
          atomIdx: [donor, acceptor],
          bondIdx: [donorBond.index],
          label: `${atom.element}–Ar`,
          why: `Неподелённая пара ${ru} перекрывается с π-системой ароматического кольца.`,
          donorIdx: donor,
          donorBondIdx: donorBond.index,
        });
        continue;
      }

      const acceptorPiBond = (incident[acceptor] ?? []).find((bond) => bond.multiple);
      if (!acceptorPiBond) continue;
      // Локальный резонанс карбоксила: OH и C=O одной кислоты не считаем
      // отдельной p,π-системой, если карбонил ни с чем не сопряжён.
      if (isCarboxylCarbon(acceptor, atoms, incident) && !piSystemAtoms.has(acceptor)) continue;

      const far = other(acceptorPiBond, acceptor);
      systems.push({
        type: "p-pi",
        atomIdx: [donor, acceptor, far],
        bondIdx: [donorBond.index, acceptorPiBond.index],
        label: `${atom.element}–${atoms[acceptor].element}${bondSymbol(acceptorPiBond.order)}${atoms[far].element}`,
        why: `У ${ru} есть неподелённая пара; атом стоит рядом с sp²-атомом π-связи, поэтому p-орбиталь пары перекрывается с π-облаком.`,
        donorIdx: donor,
        donorBondIdx: donorBond.index,
      });
    }
  }

  const hasPiPi = systems.some((system) => system.type === "pi-pi");
  const hasPPi = systems.some((system) => system.type === "p-pi");
  const hasAromatic = systems.some((system) => system.type === "aromatic");
  const verdict: ConjugationVerdict =
    hasPiPi && hasPPi ? "both" : hasPPi ? "p-pi" : hasPiPi ? "pi-pi" : hasAromatic ? "aromatic" : "none";

  const result: ConjugationResult = { systems, verdict };
  if (verdict === "none" && hasBetaDicarbonyl(atoms, bonds, incident)) {
    result.enolNote =
      "Кето-форма: карбонилы разделены CH₂, то есть двумя σ-связями, — π,π-сопряжения нет. В енольной форме появляется цепочка C=C–C=O, и сопряжение возникает.";
  }
  return result;
}

/**
 * JSON из RDKit `mol.get_json()` → граф.
 *
 * RDKit отдаёт компактный rdkitjson: элемент задан атомным номером `z`,
 * умолчания лежат в `defaults`, ароматичность — в расширении rdkitRepresentation
 * (`aromaticAtoms`, `aromaticBonds`). Порядок связей там кекулевский, поэтому
 * без расширения бензол выглядел бы как чередование двойных и одинарных.
 */
export function graphFromRdkitJson(raw: string): ConjugationGraph | null {
  let doc: any;
  try {
    doc = JSON.parse(raw);
  } catch {
    return null;
  }
  const molecule = doc?.molecules?.[0];
  if (!molecule || !Array.isArray(molecule.atoms) || !Array.isArray(molecule.bonds)) return null;

  const atomDefaults = doc?.defaults?.atom ?? {};
  const bondDefaults = doc?.defaults?.bond ?? {};
  const extensions: any[] = Array.isArray(molecule.extensions) ? molecule.extensions : [];
  const representation = extensions.find((item) => item?.name === "rdkitRepresentation") ?? {};
  const aromaticAtoms = new Set<number>(Array.isArray(representation.aromaticAtoms) ? representation.aromaticAtoms : []);
  const aromaticBonds = new Set<number>(Array.isArray(representation.aromaticBonds) ? representation.aromaticBonds : []);

  const atoms: ConjugationAtom[] = molecule.atoms.map((atom: any, index: number) => {
    const z = atom?.z ?? atomDefaults.z ?? 6;
    return {
      element: Z_ELEMENTS[z] ?? `E${z}`,
      charge: atom?.chg ?? atomDefaults.chg ?? 0,
      hydrogens: atom?.impHs ?? atomDefaults.impHs ?? 0,
      aromatic: aromaticAtoms.has(index),
    };
  });

  const bonds: ConjugationBond[] = [];
  molecule.bonds.forEach((bond: any, index: number) => {
    const pair = Array.isArray(bond?.atoms) ? bond.atoms : null;
    if (!pair || pair.length < 2) return;
    bonds.push({
      a: Number(pair[0]),
      b: Number(pair[1]),
      order: bond?.bo ?? bondDefaults.bo ?? 1,
      aromatic: aromaticBonds.has(index),
    });
  });

  return { atoms, bonds };
}
