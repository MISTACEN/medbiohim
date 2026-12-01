import { describe, expect, it } from "vitest";
import {
  ATOM_RADIUS,
  arrowGeometry,
  bondStyle,
  energyProfile,
  mechanismCatalog,
  mechanismStepSvg,
} from "@/lib/chemistry/mechanism";

const step = mechanismCatalog[0].steps[0];

describe("механизм: геометрия стрелок", () => {
  it("стрелка начинается и заканчивается у границы атомов, а не в центре", () => {
    const geo = arrowGeometry({ atomId: "o" }, { atomId: "c" }, step, 0.3);
    expect(geo).not.toBeNull();
    const o = step.atoms.find((a) => a.id === "o")!;
    const c = step.atoms.find((a) => a.id === "c")!;
    const dStart = Math.hypot(geo!.start.x - o.x, geo!.start.y - o.y);
    const dEnd = Math.hypot(geo!.end.x - c.x, geo!.end.y - c.y);
    expect(dStart).toBeGreaterThanOrEqual(ATOM_RADIUS);
    expect(dEnd).toBeGreaterThanOrEqual(ATOM_RADIUS);
    expect(geo!.d.startsWith("M ")).toBe(true);
    expect(geo!.d).toContain(" Q ");
  });

  it("стрелка от связи начинается рядом с её серединой", () => {
    const bond = step.bonds.find((b) => b.id === "c-br")!;
    const a = step.atoms.find((t) => t.id === bond.from)!;
    const b = step.atoms.find((t) => t.id === bond.to)!;
    const geo = arrowGeometry({ bondId: "c-br" }, { atomId: "br" }, step, -0.3)!;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    expect(Math.hypot(geo.start.x - mid.x, geo.start.y - mid.y)).toBeLessThan(15);
  });

  it("несуществующий атом/связь не роняет рендер", () => {
    expect(arrowGeometry({ atomId: "нет" }, { atomId: "c" }, step)).toBeNull();
    expect(arrowGeometry({ atomId: "o" }, { bondId: "нет" }, step)).toBeNull();
  });

  it("рвущаяся и образующаяся связи отличаются штрихом и цветом", () => {
    expect(bondStyle("breaking").dash).toBeTruthy();
    expect(bondStyle("forming").dash).toBeTruthy();
    expect(bondStyle(undefined).dash).toBeUndefined();
    expect(bondStyle("breaking").stroke).not.toBe(bondStyle("forming").stroke);
  });
});

describe("механизм: энергопрофиль", () => {
  it("точки идут слева направо и держатся в пределах полотна", () => {
    const geo = energyProfile(
      [
        { label: "a", energy: 0 },
        { label: "b", energy: 90 },
        { label: "c", energy: -20 },
      ],
      360,
      130,
      18,
    );
    expect(geo.points).toHaveLength(3);
    const xs = geo.points.map((p) => p.x);
    expect(xs[0]).toBeLessThan(xs[1]);
    expect(xs[1]).toBeLessThan(xs[2]);
    for (const point of geo.points) {
      expect(point.x).toBeGreaterThanOrEqual(18);
      expect(point.x).toBeLessThanOrEqual(342);
      expect(point.y).toBeGreaterThanOrEqual(18);
      expect(point.y).toBeLessThanOrEqual(112);
    }
  });
});

describe("каталог механизмов целостен", () => {
  it("все стрелки ссылаются на существующие атомы и связи", () => {
    const problems: string[] = [];
    for (const mech of mechanismCatalog) {
      for (const s of mech.steps) {
        const atomIds = new Set(s.atoms.map((a) => a.id));
        const bondIds = new Set(s.bonds.map((b) => b.id));
        for (const bond of s.bonds) {
          if (!atomIds.has(bond.from) || !atomIds.has(bond.to)) {
            problems.push(`${mech.id}/${s.id}: связь ${bond.id} ведёт в несуществующий атом`);
          }
        }
        for (const arrow of s.arrows) {
          for (const end of [arrow.from, arrow.to]) {
            if ("atomId" in end && !atomIds.has(end.atomId)) {
              problems.push(`${mech.id}/${s.id}: стрелка ${arrow.id} → атом ${end.atomId}`);
            }
            if ("bondId" in end && !bondIds.has(end.bondId)) {
              problems.push(`${mech.id}/${s.id}: стрелка ${arrow.id} → связь ${end.bondId}`);
            }
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it("у каждого механизма есть хотя бы два шага и описание", () => {
    for (const mech of mechanismCatalog) {
      expect(mech.steps.length).toBeGreaterThanOrEqual(2);
      expect(mech.reactionSummary.length).toBeGreaterThan(0);
      expect(mech.steps.every((s) => s.title.length > 0)).toBe(true);
    }
  });

  it("SVG шага содержит стрелки с маркером и не содержит NaN", () => {
    const svg = mechanismStepSvg(step);
    expect(svg).toContain("<svg");
    expect(svg).toContain("marker-end");
    expect(svg).toContain("mech-arrow");
    expect(svg).not.toContain("NaN");
  });
});
