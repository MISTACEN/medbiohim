import { describe, expect, it } from "vitest";

import {
  analyzeConjugation,
  graphFromRdkitJson,
  type ConjugationGraph,
} from "@/lib/chemistry/conjugation";

/**
 * Ручные графы: у каждого атома задана степень через число водородов.
 * Индексы атомов и связей — те же, что потом получаются из RDKit, поэтому
 * подсветка в интерфейсе ложится ровно на эти номера.
 */
type AtomSpec = [element: string, hydrogens?: number, aromatic?: boolean];

function graph(atoms: AtomSpec[], bonds: Array<[number, number, number?, boolean?]>): ConjugationGraph {
  return {
    atoms: atoms.map(([element, hydrogens, aromatic]) => ({
      element,
      hydrogens: hydrogens ?? 0,
      aromatic: Boolean(aromatic),
    })),
    bonds: bonds.map(([a, b, order, aromatic]) => ({ a, b, order: order ?? 1, aromatic: Boolean(aromatic) })),
  };
}

function benzeneRing(extraAtoms: AtomSpec[] = [], extraBonds: Array<[number, number, number?]> = []) {
  const ringAtoms: AtomSpec[] = Array.from({ length: 6 }, () => ["C", 1, true] as AtomSpec);
  const ringBonds: Array<[number, number, number?, boolean?]> = [
    [0, 1, 1, true],
    [1, 2, 2, true],
    [2, 3, 1, true],
    [3, 4, 2, true],
    [4, 5, 1, true],
    [5, 0, 2, true],
  ];
  return graph([...ringAtoms, ...extraAtoms], [...ringBonds, ...extraBonds.map(([a, b, order]) => [a, b, order, false] as [number, number, number?, boolean?])]);
}

describe("сопряжение по графу молекулы", () => {
  it("винилметиловый эфир COC=C: p,π через кислород", () => {
    const result = analyzeConjugation(
      graph(
        [["C", 3], ["O", 0], ["C", 1], ["C", 2]],
        [[0, 1], [1, 2], [2, 3, 2]],
      ),
    );
    expect(result.verdict).toBe("p-pi");
    expect(result.enolNote).toBeUndefined();
    expect(result.systems).toHaveLength(1);
    const [system] = result.systems;
    expect(system.type).toBe("p-pi");
    expect(system.donorIdx).toBe(1);
    expect([...system.atomIdx].sort()).toEqual([1, 2, 3]);
    expect(system.bondIdx).toEqual([1, 2]);
    expect(system.label).toBe("O–C=C");
    expect(system.why).toContain("неподелённая пара");
  });

  it("акриловая кислота C=CC(=O)O: и π,π, и p,π", () => {
    const result = analyzeConjugation(
      graph(
        [["C", 2], ["C", 1], ["C", 0], ["O", 0], ["O", 1]],
        [[0, 1, 2], [1, 2], [2, 3, 2], [2, 4]],
      ),
    );
    expect(result.verdict).toBe("both");
    const types = result.systems.map((system) => system.type).sort();
    expect(types).toEqual(["p-pi", "pi-pi"]);
    const piPi = result.systems.find((system) => system.type === "pi-pi");
    expect(piPi?.label).toBe("C=C–C=O");
    expect([...(piPi?.atomIdx ?? [])].sort()).toEqual([0, 1, 2, 3]);
    const pPi = result.systems.find((system) => system.type === "p-pi");
    expect(pPi?.donorIdx).toBe(4);
  });

  it("ацетоуксусная кислота CC(=O)CC(=O)O: в кето-форме сопряжения нет", () => {
    const result = analyzeConjugation(
      graph(
        [["C", 3], ["C", 0], ["O", 0], ["C", 2], ["C", 0], ["O", 0], ["O", 1]],
        [[0, 1], [1, 2, 2], [1, 3], [3, 4], [4, 5, 2], [4, 6]],
      ),
    );
    expect(result.verdict).toBe("none");
    expect(result.systems).toEqual([]);
    expect(result.enolNote).toContain("енольной");
  });

  it("этанол CCO и этиламин CCN: только σ-связи", () => {
    const ethanol = analyzeConjugation(graph([["C", 3], ["C", 2], ["O", 1]], [[0, 1], [1, 2]]));
    expect(ethanol.verdict).toBe("none");
    expect(ethanol.systems).toEqual([]);

    const ethylamine = analyzeConjugation(graph([["C", 3], ["C", 2], ["N", 2]], [[0, 1], [1, 2]]));
    expect(ethylamine.verdict).toBe("none");
    expect(ethylamine.systems).toEqual([]);
  });

  it("бензол c1ccccc1: ароматическая система", () => {
    const result = analyzeConjugation(benzeneRing());
    expect(result.verdict).toBe("aromatic");
    expect(result.systems).toHaveLength(1);
    expect(result.systems[0].type).toBe("aromatic");
    expect(result.systems[0].atomIdx).toHaveLength(6);
    expect(result.systems[0].bondIdx).toHaveLength(6);
  });

  it("анилин: пара азота уходит в ароматическое кольцо", () => {
    const result = analyzeConjugation(benzeneRing([["N", 2]], [[6, 0]]));
    expect(result.verdict).toBe("p-pi");
    const pPi = result.systems.find((system) => system.type === "p-pi");
    expect(pPi?.donorIdx).toBe(6);
    expect(pPi?.label).toBe("N–Ar");
    expect(result.systems.some((system) => system.type === "aromatic")).toBe(true);
  });

  it("уксусная кислота: OH и C=O одного карбоксила — локальный резонанс, не сопряжение", () => {
    const result = analyzeConjugation(
      graph(
        [["C", 3], ["C", 0], ["O", 0], ["O", 1]],
        [[0, 1], [1, 2, 2], [1, 3]],
      ),
    );
    expect(result.verdict).toBe("none");
    expect(result.enolNote).toBeUndefined();
  });

  it("бутадиен C=CC=C: π,π через одну σ-связь", () => {
    const result = analyzeConjugation(
      graph(
        [["C", 2], ["C", 1], ["C", 1], ["C", 2]],
        [[0, 1, 2], [1, 2], [2, 3, 2]],
      ),
    );
    expect(result.verdict).toBe("pi-pi");
    expect(result.systems[0].label).toBe("C=C–C=C");
  });

  it("пустой граф не бросает исключение", () => {
    expect(analyzeConjugation({ atoms: [], bonds: [] })).toEqual({ systems: [], verdict: "none" });
  });
});

describe("разбор JSON RDKit", () => {
  // Реальный ответ mol.get_json() для COC=C (RDKit 2026.03.6).
  const vinylEther =
    '{"rdkitjson":{"version":12},"defaults":{"atom":{"z":6,"impHs":0,"chg":0,"nRad":0,"isotope":0,"stereo":"unspecified"},"bond":{"bo":1,"stereo":"unspecified"}},"molecules":[{"atoms":[{"impHs":3},{"z":8},{"impHs":1},{"impHs":2}],"bonds":[{"atoms":[0,1]},{"atoms":[1,2]},{"bo":2,"atoms":[2,3]}],"extensions":[{"name":"rdkitRepresentation","formatVersion":2,"toolkitVersion":"2026.03.6","cipRanks":[1,3,2,0]}]}]}';

  // Бензол: связи в JSON кекулевские, ароматичность — в расширении.
  const benzene =
    '{"rdkitjson":{"version":12},"defaults":{"atom":{"z":6,"impHs":0,"chg":0,"nRad":0,"isotope":0,"stereo":"unspecified"},"bond":{"bo":1,"stereo":"unspecified"}},"molecules":[{"atoms":[{"impHs":1},{"impHs":1},{"impHs":1},{"impHs":1},{"impHs":1},{"impHs":1}],"bonds":[{"atoms":[0,1]},{"bo":2,"atoms":[1,2]},{"atoms":[2,3]},{"bo":2,"atoms":[3,4]},{"atoms":[4,5]},{"bo":2,"atoms":[5,0]}],"extensions":[{"name":"rdkitRepresentation","formatVersion":2,"toolkitVersion":"2026.03.6","aromaticAtoms":[0,1,2,3,4,5],"aromaticBonds":[0,1,2,3,4,5],"atomRings":[[0,5,4,3,2,1]]}]}]}';

  it("читает элементы, порядок связей и водороды", () => {
    const parsed = graphFromRdkitJson(vinylEther);
    expect(parsed).not.toBeNull();
    expect(parsed?.atoms.map((atom) => atom.element)).toEqual(["C", "O", "C", "C"]);
    expect(parsed?.atoms[0].hydrogens).toBe(3);
    expect(parsed?.bonds.map((bond) => bond.order)).toEqual([1, 1, 2]);
  });

  it("берёт ароматичность из расширения rdkitRepresentation", () => {
    const parsed = graphFromRdkitJson(benzene);
    expect(parsed?.atoms.every((atom) => atom.aromatic)).toBe(true);
    expect(parsed?.bonds.every((bond) => bond.aromatic)).toBe(true);
    expect(analyzeConjugation(parsed as ConjugationGraph).verdict).toBe("aromatic");
  });

  it("винилметиловый эфир из RDKit даёт p,π", () => {
    const parsed = graphFromRdkitJson(vinylEther);
    expect(analyzeConjugation(parsed as ConjugationGraph).verdict).toBe("p-pi");
  });

  it("на мусоре возвращает null", () => {
    expect(graphFromRdkitJson("не json")).toBeNull();
    expect(graphFromRdkitJson("{}")).toBeNull();
  });
});
