import { describe, expect, it } from "vitest";

import {
  analyzeConjugation,
  graphFromRdkitJson,
  type ConjugationGraph,
  type ConjugationResult,
  type ConjugationSystemType,
  type ConjugationVerdict,
} from "@/lib/chemistry/conjugation";

import { graphFromSmiles } from "@/lib/chemistry/conjugation-smiles";

import rdkitSamples from "./fixtures/conjugation-rdkit-samples.json";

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

/** SMILES → граф без RDKit (текстовый режим). */
function fromSmiles(smiles: string): ConjugationResult {
  const parsed = graphFromSmiles(smiles);
  expect(parsed, `не разобрался SMILES ${smiles}`).not.toBeNull();
  return analyzeConjugation(parsed as ConjugationGraph);
}

/** Тот же разбор, но по настоящему JSON от `Chem.MolToJSON` (RDKit 2026.09.2). */
function fromRdkitFixture(smiles: string): ConjugationResult {
  const sample = rdkitSamples.samples.find((item) => item.smiles === smiles);
  expect(sample, `нет фикстуры RDKit для ${smiles}`).toBeTruthy();
  const parsed = graphFromRdkitJson(sample!.json);
  expect(parsed, `не разобрался JSON RDKit для ${smiles}`).not.toBeNull();
  return analyzeConjugation(parsed as ConjugationGraph);
}

function typesOf(result: ConjugationResult): ConjugationSystemType[] {
  return [...new Set(result.systems.map((system) => system.type))].sort();
}

/**
 * Набор из задания. Один и тот же ожидаемый вердикт проверяется двумя путями:
 * разбором SMILES (им пользуется текстовый режим без RDKit) и настоящим JSON
 * RDKit — так расхождение парсера и библиотеки сразу видно в тесте.
 */
type Example = {
  label: string;
  smiles: string;
  verdict: ConjugationVerdict;
  types: ConjugationSystemType[];
};

const EXAMPLES: Example[] = [
  { label: "CH₂=CH–OCH₃ (винилметиловый эфир)", smiles: "COC=C", verdict: "p-pi", types: ["p-pi"] },
  { label: "CH₂=CH–COOH (акриловая кислота)", smiles: "C=CC(=O)O", verdict: "both", types: ["p-pi", "pi-pi"] },
  { label: "CH₃–CO–CH₂–COOH (кето-форма)", smiles: "CC(=O)CC(=O)O", verdict: "none", types: [] },
  { label: "CH₃–C(OH)=CH–COOH (енольная форма)", smiles: "CC(O)=CC(=O)O", verdict: "both", types: ["p-pi", "pi-pi"] },
  { label: "C₆H₅–OH (фенол)", smiles: "Oc1ccccc1", verdict: "p-pi", types: ["aromatic", "p-pi"] },
  { label: "C₆H₅–NO₂ (нитробензол)", smiles: "[O-][N+](=O)c1ccccc1", verdict: "pi-pi", types: ["aromatic", "pi-pi"] },
  { label: "C₆H₆ (бензол)", smiles: "c1ccccc1", verdict: "aromatic", types: ["aromatic"] },
  { label: "CH≡C–CH=CH₂ (винилацетилен)", smiles: "C#CC=C", verdict: "pi-pi", types: ["pi-pi"] },
  { label: "циклопентадиен", smiles: "C1C=CC=C1", verdict: "pi-pi", types: ["pi-pi"] },
  { label: "C₆H₅–CH=CH₂ (стирол)", smiles: "C=Cc1ccccc1", verdict: "pi-pi", types: ["aromatic", "pi-pi"] },
  { label: "C₆H₅–CH₃ (толуол)", smiles: "Cc1ccccc1", verdict: "aromatic", types: ["aromatic"] },
  { label: "C₂H₅OH (этанол)", smiles: "CCO", verdict: "none", types: [] },
];

describe.each(EXAMPLES)("$label — $smiles", ({ smiles, verdict, types }) => {
  it("вердикт по SMILES без RDKit", () => {
    const result = fromSmiles(smiles);
    expect(result.verdict).toBe(verdict);
    expect(typesOf(result)).toEqual(types);
  });

  it("тот же вердикт по реальному JSON RDKit", () => {
    const result = fromRdkitFixture(smiles);
    expect(result.verdict).toBe(verdict);
    expect(typesOf(result)).toEqual(types);
  });

  it("подписи и объяснение заполнены", () => {
    const result = fromRdkitFixture(smiles);
    expect(result.verdictWhy.length).toBeGreaterThan(30);
    for (const system of result.systems) {
      expect(system.label.length).toBeGreaterThan(0);
      expect(system.why.length).toBeGreaterThan(20);
    }
  });
});

describe("частные случаи из задания", () => {
  it("CH₂=CH–OCH₃: пара кислорода уходит в C=C, донор один", () => {
    const result = fromRdkitFixture("COC=C");
    expect(result.systems).toHaveLength(1);
    const [system] = result.systems;
    expect(system.type).toBe("p-pi");
    expect(system.donorIdx).toBe(1);
    expect(system.effect).toBe("+M");
    expect(system.label).toBe("O–C=C");
    expect([...system.atomIdx].sort((a, b) => a - b)).toEqual([1, 2, 3]);
    expect(system.bondIdx).toHaveLength(2);
    expect(result.verdictWhy).toContain("p,π");
    expect(result.verdictWhy).toContain("+M");
  });

  it("CH₂=CH–COOH: π,π по цепочке плюс p,π пары OH кислоты", () => {
    const result = fromRdkitFixture("C=CC(=O)O");
    expect(result.verdict).toBe("both");
    const piPi = result.systems.find((system) => system.type === "pi-pi");
    expect(piPi?.label).toBe("C=C–C=O");
    expect(piPi?.withRing).toBeFalsy();
    expect([...(piPi?.atomIdx ?? [])].sort((a, b) => a - b)).toEqual([0, 1, 2, 3]);
    const pPi = result.systems.find((system) => system.type === "p-pi");
    expect(pPi?.donorIdx).toBe(4);
    expect(pPi?.label).toBe("O–C=O");
    // Карбонильный кислород (степень 1) донором быть не должен.
    expect(result.systems.filter((system) => system.donorIdx === 3)).toHaveLength(0);
  });

  it("CH₃–CO–CH₂–COOH в кето-форме: сопряжения нет, но есть строка про енол", () => {
    const result = fromRdkitFixture("CC(=O)CC(=O)O");
    expect(result.verdict).toBe("none");
    expect(result.systems).toEqual([]);
    expect(result.enolNote).toContain("енольной");
    expect(result.enolNote).toContain("C=C–C=O");
    expect(result.enolNote).toContain("p,π");
    expect(result.tautomerNote).toBeUndefined();
    expect(result.verdictWhy).toContain("электроны остаются");
  });

  it("CH₃–C(OH)=CH–COOH в енольной форме: π,π и p,π, отдельная строка про таутомерию", () => {
    const result = fromRdkitFixture("CC(O)=CC(=O)O");
    expect(result.verdict).toBe("both");
    const piPi = result.systems.find((system) => system.type === "pi-pi");
    expect(piPi?.label).toBe("C=C–C=O");
    const enolDonor = result.systems.find(
      (system) => system.type === "p-pi" && system.label === "O–C=C" && system.donorIdx === 2,
    );
    expect(enolDonor).toBeTruthy();
    expect(result.tautomerNote).toContain("енольная форма");
    expect(result.enolNote).toBeUndefined();
  });

  it("C₆H₅–OH: +M, пара кислорода сопрягается с кольцом", () => {
    const result = fromRdkitFixture("Oc1ccccc1");
    expect(result.verdict).toBe("p-pi");
    const pPi = result.systems.find((system) => system.type === "p-pi");
    expect(pPi?.label).toBe("O–Ar");
    expect(pPi?.effect).toBe("+M");
    expect(pPi?.donorIdx).toBe(0);
    expect(result.verdictWhy).toContain("ароматического кольца");
    expect(result.verdictWhy).toContain("+M");
  });

  it("C₆H₅–NO₂: −M, π-связь нитрогруппы сопряжена с кольцом", () => {
    const result = fromRdkitFixture("[O-][N+](=O)c1ccccc1");
    expect(result.verdict).toBe("pi-pi");
    const ringPi = result.systems.find((system) => system.type === "pi-pi" && system.withRing);
    expect(ringPi?.label).toBe("Ar–N=O");
    expect(ringPi?.effect).toBe("-M");
    expect(ringPi?.atomIdx).toHaveLength(3);
    // Заряженный азот и O⁻ — не доноры неподелённой пары.
    expect(result.systems.filter((system) => system.type === "p-pi")).toHaveLength(0);
    expect(result.verdictWhy).toContain("−M");
  });

  it("бензол: только ароматическая система, без ложного π,π", () => {
    const result = fromRdkitFixture("c1ccccc1");
    expect(result.verdict).toBe("aromatic");
    expect(result.systems).toHaveLength(1);
    expect(result.systems[0].atomIdx).toHaveLength(6);
    expect(result.systems[0].bondIdx).toHaveLength(6);
    expect(result.systems.some((system) => system.type === "pi-pi")).toBe(false);
  });

  it("CH≡C–CH=CH₂: тройная и двойная через одну σ-связь", () => {
    const result = fromRdkitFixture("C#CC=C");
    expect(result.verdict).toBe("pi-pi");
    const [system] = result.systems;
    expect(system.label).toBe("C≡C–C=C");
    expect(system.bondIdx).toHaveLength(3);
  });

  it("циклопентадиен: две двойные через CH₂ кольца", () => {
    const result = fromRdkitFixture("C1C=CC=C1");
    expect(result.verdict).toBe("pi-pi");
    expect(result.systems).toHaveLength(1);
    expect(result.systems[0].label).toBe("C=C–C=C");
  });

  it("стирол: π,π с кольцом, а не только ароматика", () => {
    const result = fromRdkitFixture("C=Cc1ccccc1");
    const ringPi = result.systems.find((system) => system.type === "pi-pi" && system.withRing);
    expect(ringPi?.label).toBe("Ar–C=C");
    expect(result.verdict).toBe("pi-pi");
  });

  it("толуол: метил не донор, сопряжения сверх ароматики нет", () => {
    const result = fromRdkitFixture("Cc1ccccc1");
    expect(result.verdict).toBe("aromatic");
    expect(result.systems.some((system) => system.type === "p-pi")).toBe(false);
  });
});

describe("ручные графы (инварианты без библиотек)", () => {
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

  it("этанол CCO и этиламин CCN: только σ-связи", () => {
    const ethanol = analyzeConjugation(graph([["C", 3], ["C", 2], ["O", 1]], [[0, 1], [1, 2]]));
    expect(ethanol.verdict).toBe("none");
    expect(ethanol.systems).toEqual([]);

    const ethylamine = analyzeConjugation(graph([["C", 3], ["C", 2], ["N", 2]], [[0, 1], [1, 2]]));
    expect(ethylamine.verdict).toBe("none");
    expect(ethylamine.systems).toEqual([]);
  });

  it("анилин: пара азота уходит в ароматическое кольцо", () => {
    const result = analyzeConjugation(benzeneRing([["N", 2]], [[6, 0]]));
    expect(result.verdict).toBe("p-pi");
    const pPi = result.systems.find((system) => system.type === "p-pi");
    expect(pPi?.donorIdx).toBe(6);
    expect(pPi?.label).toBe("N–Ar");
    expect(pPi?.effect).toBe("+M");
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
    expect(result.tautomerNote).toBeUndefined();
  });

  it("бензойная кислота: карбоксил сопряжён с кольцом (−M), отдельного p,π нет", () => {
    const result = fromSmiles("OC(=O)c1ccccc1");
    expect(result.verdict).toBe("pi-pi");
    const ringPi = result.systems.find((system) => system.type === "pi-pi" && system.withRing);
    expect(ringPi?.label).toBe("Ar–C=O");
    expect(result.systems.filter((system) => system.type === "p-pi")).toHaveLength(0);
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

  it("пустой граф не бросает исключение и честно говорит «нет»", () => {
    const result = analyzeConjugation({ atoms: [], bonds: [] });
    expect(result.systems).toEqual([]);
    expect(result.verdict).toBe("none");
    expect(result.verdictWhy.length).toBeGreaterThan(0);
  });

  it("битые входы нормализуются, а не падают", () => {
    const broken = [
      { atoms: [], bonds: [{ a: 0, b: 1, order: 2 }] },
      { atoms: [{ element: "C" }, { element: "C" }], bonds: [{ a: 0, b: 1, order: 0 }] },
      { atoms: [{ element: "C" }, { element: "O" }], bonds: [{ a: 0, b: 0, order: 2 }] },
    ];
    for (const input of broken) {
      const result = analyzeConjugation(input as ConjugationGraph);
      expect(["none", "p-pi", "pi-pi", "both", "aromatic"]).toContain(result.verdict);
    }
  });
});

describe("разбор JSON RDKit", () => {
  it("фикстура снята настоящим RDKit и все образцы разбираются", () => {
    expect(rdkitSamples.rdkitVersion).toMatch(/^\d{4}\.\d{2}\.\d+$/);
    expect(rdkitSamples.samples.length).toBeGreaterThanOrEqual(13);
    for (const sample of rdkitSamples.samples) {
      const parsed = graphFromRdkitJson(sample.json);
      expect(parsed, sample.smiles).not.toBeNull();
      expect(parsed?.atoms.length).toBeGreaterThan(0);
    }
  });

  it("читает элементы, порядок связей и водороды", () => {
    const parsed = graphFromRdkitJson(rdkitSamples.samples.find((item) => item.smiles === "COC=C")!.json);
    expect(parsed?.atoms.map((atom) => atom.element)).toEqual(["C", "O", "C", "C"]);
    expect(parsed?.atoms.map((atom) => atom.hydrogens)).toEqual([3, 0, 1, 2]);
    expect(parsed?.bonds.map((bond) => bond.order)).toEqual([1, 1, 2]);
  });

  it("берёт ароматичность из расширения rdkitRepresentation", () => {
    const parsed = graphFromRdkitJson(rdkitSamples.samples.find((item) => item.smiles === "c1ccccc1")!.json);
    expect(parsed?.atoms.every((atom) => atom.aromatic)).toBe(true);
    expect(parsed?.bonds.every((bond) => bond.aromatic)).toBe(true);
    expect(analyzeConjugation(parsed as ConjugationGraph).verdict).toBe("aromatic");
  });

  it("нитрогруппа приходит в зарядо-разделённой форме: N⁺ и O⁻", () => {
    const parsed = graphFromRdkitJson(
      rdkitSamples.samples.find((item) => item.smiles === "[O-][N+](=O)c1ccccc1")!.json,
    );
    const charges = (parsed?.atoms ?? []).map((atom) => atom.charge ?? 0);
    expect(charges).toContain(1);
    expect(charges).toContain(-1);
  });

  it("на мусоре возвращает null", () => {
    expect(graphFromRdkitJson("не json")).toBeNull();
    expect(graphFromRdkitJson("{}")).toBeNull();
    expect(graphFromRdkitJson('{"molecules":[]}')).toBeNull();
  });
});

describe("SMILES → граф без RDKit (текстовый режим)", () => {
  it("считает элементы, заряды и водороды", () => {
    const graph = graphFromSmiles("[O-][N+](=O)c1ccccc1");
    expect(graph?.atoms[0]).toMatchObject({ element: "O", charge: -1, hydrogens: 0 });
    expect(graph?.atoms[1]).toMatchObject({ element: "N", charge: 1, hydrogens: 0 });
    expect(graph?.atoms.slice(3).every((atom) => atom.aromatic)).toBe(true);
    expect(graph?.atoms.slice(4).every((atom) => atom.hydrogens === 1)).toBe(true);
  });

  it("понимает ветвления, замыкания колец и ароматику", () => {
    const acid = graphFromSmiles("CC(=O)CC(=O)O");
    expect(acid?.atoms.map((atom) => atom.element)).toEqual(["C", "C", "O", "C", "C", "O", "O"]);
    expect(acid?.bonds).toHaveLength(6);
    const ring = graphFromSmiles("C1C=CC=C1");
    expect(ring?.atoms).toHaveLength(5);
    expect(ring?.bonds.filter((bond) => bond.order === 2)).toHaveLength(2);
  });

  it("совпадает с RDKit по числу атомов и связей на всех образцах", () => {
    for (const sample of rdkitSamples.samples) {
      const offline = graphFromSmiles(sample.smiles);
      const real = graphFromRdkitJson(sample.json);
      expect(offline, sample.smiles).not.toBeNull();
      expect(offline?.atoms.length, sample.smiles).toBe(real?.atoms.length);
      expect(offline?.bonds.length, sample.smiles).toBe(real?.bonds.length);
    }
  });

  it("не падает на мусоре и отдаёт null", () => {
    for (const bad of ["", "   ", "не json", "C1CC", "C)", "Xx", "[(]", "C=1"]) {
      expect(graphFromSmiles(bad)).toBeNull();
    }
  });
});
