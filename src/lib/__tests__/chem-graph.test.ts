import { describe, expect, it } from "vitest";
import { formulaFromGraph, graphToSmiles, type GraphAtom, type GraphBond } from "@/lib/chem-graph";

const atoms = (list: string[]): GraphAtom[] => list.map((element, index) => ({ id: `a${index}`, element }));
const chain = (count: number, order = 1): GraphBond[] =>
  Array.from({ length: count - 1 }, (_, index) => ({ a: `a${index}`, b: `a${index + 1}`, order }));

describe("схема, собранная на сетке", () => {
  it("этанол: формула, масса и SMILES", () => {
    const graph = atoms(["C", "C", "O"]);
    expect(formulaFromGraph(graph, chain(3)).formula).toBe("C2H6O");
    expect(formulaFromGraph(graph, chain(3)).mass).toBe(46.069);
    expect(graphToSmiles(graph, chain(3))).toBe("CCO");
  });

  it("бензол: кольцо замыкается цифрой", () => {
    const ring = atoms(["C", "C", "C", "C", "C", "C"]);
    const bonds: GraphBond[] = [
      { a: "a0", b: "a1", order: 1 },
      { a: "a1", b: "a2", order: 1 },
      { a: "a2", b: "a3", order: 1 },
      { a: "a3", b: "a4", order: 1 },
      { a: "a4", b: "a5", order: 1 },
      { a: "a5", b: "a0", order: 1 },
    ];
    // Одинарные связи в кольце — это циклогексан.
    expect(formulaFromGraph(ring, bonds).formula).toBe("C6H12");
    // Кекулевский бензол: три чередующиеся двойные связи дают C6H6.
    const kekule = bonds.map((bond, index) => ({ ...bond, order: index % 2 === 0 ? 2 : 1 }));
    expect(formulaFromGraph(ring, kekule).formula).toBe("C6H6");
    const smiles = graphToSmiles(ring, kekule);
    expect(smiles).toContain("=");
  });

  it("двойная связь учитывается в водородах и в SMILES", () => {
    const graph = atoms(["C", "C", "O"]);
    const bonds: GraphBond[] = [
      { a: "a0", b: "a1", order: 1 },
      { a: "a1", b: "a2", order: 2 },
    ];
    expect(formulaFromGraph(graph, bonds).formula).toBe("C2H4O");
    expect(graphToSmiles(graph, bonds)).toBe("CC=O");
  });

  it("ветвление выводится в скобках", () => {
    const graph = atoms(["C", "C", "C", "O"]);
    const bonds: GraphBond[] = [
      { a: "a0", b: "a1", order: 1 },
      { a: "a1", b: "a2", order: 1 },
      { a: "a1", b: "a3", order: 1 },
    ];
    expect(formulaFromGraph(graph, bonds).formula).toBe("C3H8O");
    expect(graphToSmiles(graph, bonds)).toContain("(");
  });

  it("связь в удалённый атом не портит валентность и формулу", () => {
    const ring = atoms(["C", "C"]);
    const bonds: GraphBond[] = [
      { a: "a0", b: "a1", order: 1 },
      { a: "a1", b: "ghost", order: 1 },
    ];
    expect(formulaFromGraph(ring, bonds).formula).toBe("C2H6");
    expect(graphToSmiles(ring, bonds)).toBe("CC");
  });

  it("пустая схема не ломает вывод", () => {
    expect(graphToSmiles([], [])).toBe("");
    expect(formulaFromGraph([], []).formula).toBe("");
  });
});
