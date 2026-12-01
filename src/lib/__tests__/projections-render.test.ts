import { describe, expect, it } from "vitest";
import { renderProjection, PROJECTION_TABS, type ProjectionKind } from "@/lib/chemistry/projections";
import { assignFischerRS, hexoseChain, ligand } from "@/lib/chemistry/projections/fischerCip";
import { inspectMolecule } from "@/lib/chemistry/projections/capability";

const KINDS: ProjectionKind[] = ["fischer", "haworth", "newman", "sawhorse", "chair"];

const GLUCOSE_SMILES = "OC[C@H]1O[C@@H](O)[C@H](O)[C@@H](O)[C@H]1O";

function expectValidSvg(svg: string) {
  expect(svg.startsWith("<svg")).toBe(true);
  const box = svg.match(/viewBox="([^"]+)"/)?.[1].split(/\s+/).map(Number) ?? [];
  expect(box.length).toBe(4);
  const [, , width, height] = box;
  for (const m of svg.matchAll(/<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g)) {
    for (const value of m.slice(1, 5).map(Number)) expect(Number.isFinite(value)).toBe(true);
    for (const [i, value] of m.slice(1, 5).map(Number).entries()) {
      expect(value).toBeGreaterThanOrEqual(-1);
      expect(value).toBeLessThanOrEqual((i % 2 === 0 ? width : height) + 1);
    }
  }
  for (const m of svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)"/g)) {
    expect(Number(m[1])).toBeLessThanOrEqual(width);
    expect(Number(m[2])).toBeLessThanOrEqual(height);
  }
  expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
  expect(svg).toContain("viewBox=");
  expect(svg).toContain('fill="#fff"');
  expect(svg).toContain("</svg>");
  expect(svg).not.toMatch(/NaN|undefined|Infinity/);
  expect(svg.length).toBeGreaterThan(200);
}

describe("projection renderers", () => {
  it("каждый вид даёт валидный svg", () => {
    for (const kind of KINDS) {
      const result = renderProjection(kind, { name: "Ethane", smiles: "CC" });
      expect(result.kind).toBe(kind);
      expectValidSvg(result.svg);
      expect(result.note && result.note.length > 0).toBe(true);
    }
  });

  it("пустой вход не падает и не рисует мусор", () => {
    for (const kind of KINDS) {
      const result = renderProjection(kind, {});
      expectValidSvg(result.svg);
      expect(result.applicable).toBe(true);
    }
  });

  it("sawhorse — это не Newman: другая геометрия и другая подпись", () => {
    const sawhorse = renderProjection("sawhorse", { name: "Ethane", smiles: "CC" });
    const newman = renderProjection("newman", { name: "Ethane", smiles: "CC" });
    expect(sawhorse.svg).not.toBe(newman.svg);
    expect(sawhorse.note).toContain("Sawhorse");
    expect(sawhorse.svg).toContain("Sawhorse");
    expect(sawhorse.svg).not.toContain("≈Newman");
    // в sawhorse видны обе точки углерода, в Newman — одна окружность
    expect(sawhorse.svg).toContain("C1");
    expect(sawhorse.svg).toContain("C2");
  });

  it("sawhorse и Newman различают заслонённую и заторможённую формы", () => {
    for (const kind of ["sawhorse", "newman"] as const) {
      const staggered = renderProjection(kind, { name: "Ethane", smiles: "CC", [kind]: { angle: 60 } } as never);
      const eclipsed = renderProjection(kind, { name: "Ethane", smiles: "CC", [kind]: { angle: 0 } } as never);
      expect(staggered.svg).not.toBe(eclipsed.svg);
      expect(staggered.note).toContain("заторможённая");
      expect(eclipsed.note).toContain("заслонённая");
    }
  });

  it("Newman подписывает все шесть заместителей", () => {
    const result = renderProjection("newman", {
      name: "Ethane",
      smiles: "CC",
      newman: { angle: 60, front: ["H", "Cl", "Br"], back: ["CH3", "H", "OH"] },
    });
    for (const group of ["Cl", "Br", "CH3", "OH"]) expect(result.svg).toContain(`>${group}<`);
    expect(result.svg).toContain("front: H – Cl – Br");
    expect(result.svg).toContain("back: CH3 – H – OH");
  });

  it("кресло содержит явные ax/eq и чередует вверх/вниз", () => {
    const result = renderProjection("chair", { name: "Cyclohexane", smiles: "C1CCCCC1" });
    expectValidSvg(result.svg);
    expect(result.svg).toContain(">ax<");
    expect(result.svg).toContain(">eq<");
    expect(result.svg).toMatch(/C1↑ C2↓ C3↑ C4↓ C5↑ C6↓|C1↓ C2↑ C3↓ C4↑ C5↓ C6↑/);
  });

  it("флип кресла переставляет ax и eq", () => {
    const base = renderProjection("chair", { name: "Methylcyclohexane", smiles: "CC1CCCCC1" });
    const flipped = renderProjection("chair", { name: "Methylcyclohexane", smiles: "CC1CCCCC1", chair: { flipped: true } });
    expect(base.svg).toContain(">Me<");
    expect(flipped.svg).toContain(">Me<");
    expect(flipped.svg).not.toBe(base.svg);
    expect(base.note).toContain("экваториальном");
    expect(flipped.note).toContain("аксиальное");
    expect(flipped.svg).toContain("после флипа");
  });

  it("Haworth различает α и β и подписывает up/down", () => {
    const alpha = renderProjection("haworth", { name: "D-Glucose", smiles: GLUCOSE_SMILES, haworth: { anomer: "alpha" } });
    const beta = renderProjection("haworth", { name: "D-Glucose", smiles: GLUCOSE_SMILES, haworth: { anomer: "beta" } });
    expect(alpha.svg).not.toBe(beta.svg);
    expect(alpha.note).toContain("α");
    expect(beta.note).toContain("β");
    expect(alpha.svg).toContain("up — над плоскостью кольца");
    expect(alpha.svg).toContain("CH₂OH");
  });

  it("Fischer даёт D/L и R/S по CIP для глюкозы и глицеральдегида", () => {
    const glucose = renderProjection("fischer", { name: "D-Glucose", smiles: GLUCOSE_SMILES });
    expect(glucose.fidelity).toBe("educational");
    expect(glucose.svg).toContain("2R");
    expect(glucose.svg).toContain("3S");
    expect(glucose.svg).toContain("4R");
    expect(glucose.svg).toContain("5R");
    expect(glucose.svg).toContain("D-глюкоза");

    const lGlucose = renderProjection("fischer", { name: "L-Glucose", smiles: GLUCOSE_SMILES });
    expect(lGlucose.svg).toContain("2S");
    expect(lGlucose.svg).toContain("L-глюкоза");

    const glyceraldehyde = renderProjection("fischer", { name: "D-Glyceraldehyde", smiles: "OC[C@@H](O)C=O" });
    expect(glyceraldehyde.svg).toContain("2R");
  });

  it("Fischer честно пишет schematic, если стереохимии нет", () => {
    const result = renderProjection("fischer", { name: "Some chain", smiles: "CCCCC" });
    expect(result.fidelity).toBe("schematic");
    expect(result.svg).toContain("нет стереохимических данных");
  });

  it("бессмысленная проекция объясняется, а не рисуется", () => {
    const benzene = { name: "Benzene", smiles: "c1ccccc1" };
    for (const kind of ["chair", "haworth", "newman", "sawhorse"] as const) {
      const result = renderProjection(kind, benzene);
      expect(result.applicable).toBe(false);
      expect(result.fidelity).toBe("schematic");
      expect(result.note).toBeTruthy();
      expect(result.svg).toContain("не применима");
      expectValidSvg(result.svg);
    }
  });

  it("этен и ацетилен не дают sawhorse", () => {
    expect(renderProjection("sawhorse", { name: "Ethene", smiles: "C=C" }).applicable).toBe(false);
    expect(renderProjection("sawhorse", { name: "Acetylene", smiles: "C#C" }).applicable).toBe(false);
    expect(renderProjection("newman", { name: "Ethane", smiles: "CC" }).applicable).toBe(true);
  });

  it("явные центры Fischer работают без SMILES", () => {
    const result = renderProjection("fischer", {
      name: "Учебный пример",
      fischer: { centers: [{ left: "H", right: "OH" }, { left: "OH", right: "H" }] },
    });
    expect(result.applicable).toBe(true);
    expectValidSvg(result.svg);
    expect(result.svg).toContain("Учебный пример");
  });

  it("вкладки проекций включают sawhorse", () => {
    expect(PROJECTION_TABS.map((tab) => tab.key)).toEqual(["fischer", "haworth", "newman", "sawhorse", "chair"]);
  });
});

describe("projection chemistry", () => {
  it("CIP: D-глюкоза — 2R,3S,4R,5R", () => {
    const centers = [2, 3, 4, 5];
    const sides = [
      { left: "H", right: "OH" },
      { left: "OH", right: "H" },
      { left: "H", right: "OH" },
      { left: "H", right: "OH" },
    ];
    const result = centers.map((carbon, i) =>
      assignFischerRS({
        top: hexoseChain(carbon - 1, -1, 1),
        right: ligand(sides[i].right),
        bottom: hexoseChain(carbon + 1, 1, 6),
        left: ligand(sides[i].left),
      }),
    );
    expect(result).toEqual(["R", "S", "R", "R"]);
  });

  it("CIP: D-глицеральдегид R, L-глицеральдегид S", () => {
    const d = assignFischerRS({ top: ligand("CHO"), right: ligand("OH"), bottom: ligand("CH2OH"), left: ligand("H") });
    const l = assignFischerRS({ top: ligand("CHO"), right: ligand("H"), bottom: ligand("CH2OH"), left: ligand("OH") });
    expect(d).toBe("R");
    expect(l).toBe("S");
  });

  it("CIP: неразличимые лиганды — null, а не выдумка", () => {
    expect(assignFischerRS({ top: ligand("H"), right: ligand("H"), bottom: ligand("H"), left: ligand("H") })).toBeNull();
  });

  it("кольцо глюкозы распознаётся как шестичленное", () => {
    expect(inspectMolecule({ smiles: GLUCOSE_SMILES }).ringSizes).toContain(6);
    expect(inspectMolecule({ smiles: "C1CCCCC1" }).ringSizes).toEqual([6]);
    expect(inspectMolecule({ smiles: "c1ccccc1" }).aromaticOnly).toBe(true);
  });
});
