import { describe, expect, it } from "vitest";
import {
  FRAGMENTS,
  areNeighbours,
  keyOf,
  neighbourNodes,
  placeFragment,
} from "@/lib/chem-lattice";
import { formulaFromGraph, graphToSmiles } from "@/lib/chem-graph";

const graph = (atoms: Array<[number, number, string]>, bonds: Array<[number, number, number]>) => {
  const nodes = atoms.map(([r, c, element]) => ({ id: keyOf(r, c), element, r, c }));
  const edges = bonds.map(([i, j, order]) => ({ a: nodes[i].id, b: nodes[j].id, order }));
  return { nodes, edges };
};

describe("решётка редактора", () => {
  it("соседи — по горизонтали, вертикали и диагоналям", () => {
    expect(areNeighbours(keyOf(1, 1), keyOf(1, 2))).toBe(true);
    expect(areNeighbours(keyOf(1, 1), keyOf(2, 2))).toBe(true);
    expect(areNeighbours(keyOf(1, 1), keyOf(2, 0))).toBe(true);
    expect(areNeighbours(keyOf(1, 1), keyOf(1, 3))).toBe(false);
    expect(areNeighbours(keyOf(1, 1), keyOf(1, 1))).toBe(false);
    expect(neighbourNodes(keyOf(0, 0), 6, 10).length).toBe(3);
  });

  it("бензол из шаблона — это C6H6 и SMILES с замыканием кольца", () => {
    const fragment = FRAGMENTS["Бензол"];
    const placed = placeFragment(fragment, { r: 0, c: 0 }, 6, 10, new Set());
    expect(placed).not.toBeNull();
    const nodes = placed!.map((atom) => ({ id: atom.id, element: atom.element }));
    const edges = fragment.bonds.map(([i, j, order]) => ({ a: placed![i].id, b: placed![j].id, order }));
    expect(formulaFromGraph(nodes, edges).formula).toBe("C6H6");
    const smiles = graphToSmiles(nodes, edges);
    expect(smiles).toContain("1");
    expect(smiles.replace(/[^C]/g, "")).toHaveLength(6);
  });

  it("циклогексан из шаблона — C6H12 (все связи одинарные)", () => {
    const fragment = FRAGMENTS["Циклогексан"];
    const placed = placeFragment(fragment, { r: 0, c: 0 }, 6, 10, new Set());
    const nodes = placed!.map((atom) => ({ id: atom.id, element: atom.element }));
    const edges = fragment.bonds.map(([i, j, order]) => ({ a: placed![i].id, b: placed![j].id, order }));
    expect(formulaFromGraph(nodes, edges).formula).toBe("C6H12");
  });

  it("карбоксил добавляет два кислорода к углероду", () => {
    const fragment = FRAGMENTS["Карбоксил (COOH)"];
    const placed = placeFragment(fragment, { r: 0, c: 0 }, 6, 10, new Set());
    const nodes = placed!.map((atom) => ({ id: atom.id, element: atom.element }));
    const edges = fragment.bonds.map(([i, j, order]) => ({ a: placed![i].id, b: placed![j].id, order }));
    expect(formulaFromGraph(nodes, edges).formula).toBe("CH2O2");
  });

  it("фрагмент не вставляется, если место занято", () => {
    const occupied = new Set([keyOf(0, 0), keyOf(0, 1), keyOf(0, 2), keyOf(1, 0), keyOf(1, 1), keyOf(1, 2), keyOf(2, 0), keyOf(2, 1), keyOf(2, 2)]);
    expect(placeFragment(FRAGMENTS["Бензол"], { r: 0, c: 0 }, 6, 10, occupied)).not.toBeNull();
    expect(placeFragment(FRAGMENTS["Бензол"], { r: 0, c: 0 }, 2, 2, new Set())).toBeNull();
  });
});
