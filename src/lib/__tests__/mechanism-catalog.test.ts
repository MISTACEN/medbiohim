import { describe, expect, it } from "vitest";
import {
  arrowGeometry,
  comparePairForKind,
  compareStepCount,
  countHumps,
  defaultComparePair,
  energyProfile,
  mechanismById,
  mechanismCatalog,
  pairMechanismSteps,
  resolveComparePair,
  stepPairDiff,
} from "@/lib/chemistry/mechanism";
import type { Mechanism, MechanismStep } from "@/lib/chemistry/mechanism";

/** Семь механизмов из учебного списка — они должны быть разобраны целиком. */
const REQUIRED = [
  "sn2",
  "sn1",
  "ade-propene-hbr",
  "an-carbonyl",
  "sear-nitration",
  "e2",
  "e1",
] as const;


function stepById(mechanism: Mechanism, id: string): MechanismStep {
  const step = mechanism.steps.find((s) => s.id === id);
  if (!step) throw new Error(`${mechanism.id}: нет шага ${id}`);
  return step;
}

describe("каталог механизмов: обязательный разбор", () => {
  it.each(REQUIRED)("%s: не меньше двух шагов, у шагов есть атомы и связи", (id) => {
    const mechanism = mechanismById(id);
    expect(mechanism).toBeDefined();
    expect(mechanism!.steps.length).toBeGreaterThanOrEqual(2);

    for (const step of mechanism!.steps) {
      expect(step.atoms.length).toBeGreaterThanOrEqual(2);
      expect(step.bonds.length).toBeGreaterThanOrEqual(1);
      expect(step.title.trim()).not.toBe("");
      expect(step.description ?? "").not.toBe("");
    }
  });

  it.each(REQUIRED)("%s: связи ссылаются только на существующие атомы", (id) => {
    const mechanism = mechanismById(id)!;
    for (const step of mechanism.steps) {
      const atomIds = new Set(step.atoms.map((a) => a.id));
      expect(atomIds.size).toBe(step.atoms.length);
      const bondIds = new Set(step.bonds.map((b) => b.id));
      expect(bondIds.size).toBe(step.bonds.length);
      for (const bond of step.bonds) {
        expect(atomIds.has(bond.from), `${step.id}: связь ${bond.id} из несуществующего атома`).toBe(true);
        expect(atomIds.has(bond.to), `${step.id}: связь ${bond.id} в несуществующий атом`).toBe(true);
        expect(bond.from).not.toBe(bond.to);
      }
    }
  });

  it.each(REQUIRED)("%s: все стрелки решаются в геометрию (атом/связь существуют)", (id) => {
    const mechanism = mechanismById(id)!;
    for (const step of mechanism.steps) {
      const atomIds = new Set(step.atoms.map((a) => a.id));
      const bondIds = new Set(step.bonds.map((b) => b.id));
      for (const arrow of step.arrows) {
        if ("atomId" in arrow.from) expect(atomIds.has(arrow.from.atomId)).toBe(true);
        if ("bondId" in arrow.from) expect(bondIds.has(arrow.from.bondId)).toBe(true);
        if ("atomId" in arrow.to) expect(atomIds.has(arrow.to.atomId)).toBe(true);
        if ("bondId" in arrow.to) expect(bondIds.has(arrow.to.bondId)).toBe(true);
        const geometry = arrowGeometry(arrow.from, arrow.to, step, arrow.curvature ?? 0.35);
        expect(geometry, `${step.id}: стрелка ${arrow.id} не построилась`).not.toBeNull();
        expect(geometry!.d).not.toContain("NaN");
      }
    }
  });

  it.each(REQUIRED)("%s: у каждого шага есть точка энергии, а профиль без NaN", (id) => {
    const mechanism = mechanismById(id)!;
    expect(mechanism.energy?.length ?? 0).toBeGreaterThan(1);
    const stepIds = new Set(mechanism.steps.map((s) => s.id));

    for (const point of mechanism.energy!) {
      expect(Number.isFinite(point.energy)).toBe(true);
      if (point.stepId) {
        expect(stepIds.has(point.stepId), `${id}: энергия ссылается на шаг ${point.stepId}`).toBe(
          true,
        );
      }
    }
    const energySteps = new Set(mechanism.energy!.map((p) => p.stepId).filter(Boolean));
    for (const step of mechanism.steps) {
      expect(energySteps.has(step.id), `${id}: у шага ${step.id} нет энергии`).toBe(true);
    }

    const geometry = energyProfile(mechanism.energy!, 360, 130);
    expect(geometry.points).toHaveLength(mechanism.energy!.length);
    for (const point of geometry.points) {
      expect(Number.isFinite(point.x)).toBe(true);
      expect(Number.isFinite(point.y)).toBe(true);
    }
    expect(geometry.d).not.toContain("NaN");
    expect(geometry.d.startsWith("M ")).toBe(true);
  });

  it.each(REQUIRED)("%s: первый шаг показывает движение электронов", (id) => {
    const mechanism = mechanismById(id)!;
    expect(mechanism.steps[0].arrows.length).toBeGreaterThan(0);
    expect(mechanism.steps.some((step) => step.arrows.length > 0)).toBe(true);
  });
});

describe("химия шагов: направления и состояния", () => {
  it("AdE: H⁺ идёт к концевому CH₂, катион остаётся на вторичном C2", () => {
    const ade = mechanismById("ade-propene-hbr")!;

    // Стартовые реагенты: пропен + HBr, стрелка от π-связи к протону.
    const attack = ade.steps[0];
    const protonArrow = attack.arrows.find(
      (arrow) => "atomId" in arrow.to && arrow.to.atomId === "h",
    );
    expect(protonArrow).toBeDefined();
    expect("bondId" in protonArrow!.from && protonArrow!.from.bondId).toBe("c1-c2");
    // Пара связи H–Br уходит к брому, а не к водороду.
    const bromideArrow = attack.arrows.find(
      (arrow) => "atomId" in arrow.to && arrow.to.atomId === "br",
    );
    expect(bromideArrow).toBeDefined();

    // Интермедиат: катион на C2, водород уже на C1.
    const cation = stepById(ade, "ade-2");
    expect(cation.atoms.find((a) => a.id === "c2")?.charge).toBe("+");
    expect(cation.atoms.find((a) => a.id === "c1")?.label).toBe("CH₃");
    expect(cation.bonds.some((b) => b.id === "c1-h1")).toBe(true);
    expect(cation.atoms.find((a) => a.id === "c2")?.label).toBe("CH");

    // Продукт: бром на среднем углероде, а не на концевом.
    const product = ade.steps[ade.steps.length - 1];
    expect(product.bonds.some((b) => b.id === "c2-br")).toBe(true);
    expect(product.bonds.some((b) => b.id === "c1-br")).toBe(false);
  });

  it("SEAr: аренониевый ион — sp³-углерод без заряда и две двойные связи", () => {
    const sear = mechanismById("sear-nitration")!;
    const arenium = stepById(sear, "sear-2");

    const attacked = arenium.atoms.find((a) => a.id === "c3")!;
    expect(attacked.charge).toBeUndefined();

    const aroundAttacked = arenium.bonds.filter((b) => b.from === "c3" || b.to === "c3");
    expect(aroundAttacked).toHaveLength(4);
    expect(aroundAttacked.every((b) => b.order === 1)).toBe(true);

    const ringBonds = arenium.bonds.filter((b) => b.id.startsWith("c") && !b.id.includes("n") && !b.id.includes("h"));
    const doubleBonds = ringBonds.filter((b) => b.order === 2);
    expect(doubleBonds).toHaveLength(2);

    // Заряд в аренонии — на кольцевом углероде, а не на электрофиле.
    expect(arenium.atoms.find((a) => a.id === "c6")?.charge).toBe("+");
    expect(arenium.atoms.find((a) => a.id === "n")?.charge).toBeUndefined();
  });

  it("SEAr: продукт — нитробензол с NO₂ на атакованном углероде", () => {
    const sear = mechanismById("sear-nitration")!;
    const product = sear.steps[sear.steps.length - 1];
    expect(product.bonds.some((b) => b.id === "c3-n")).toBe(true);
    expect(product.atoms.some((a) => a.id === "h")).toBe(false);
  });

  it("Aₙ: в алкоксиде нет обратной стрелки, протон приходит на кислород", () => {
    const an = mechanismById("an-carbonyl")!;
    const alkoxide = stepById(an, "an-2");
    expect(alkoxide.arrows).toEqual([]);
    expect(alkoxide.atoms.find((a) => a.id === "o")?.charge).toBe("−");

    const protonation = stepById(an, "an-3");
    expect(protonation.arrows).toHaveLength(1);
    const arrow = protonation.arrows[0];
    expect("atomId" in arrow.from && arrow.from.atomId).toBe("o");
    expect("atomId" in arrow.to && arrow.to.atomId).toBe("h");
  });

  it("SN2: нет карбокатионного интермедиата", () => {
    const sn2 = mechanismById("sn2")!;
    expect(sn2.steps).toHaveLength(2);
    const charged = sn2.steps.flatMap((step) => step.atoms.filter((a) => a.charge === "+"));
    expect(charged).toEqual([]);
  });

  it("SN1: исходный галогеналкан нейтрален, у Br⁻ четыре пары", () => {
    const sn1 = mechanismById("sn1")!;
    const start = sn1.steps[0];
    expect(start.atoms.find((a) => a.id === "c")?.charge).toBeUndefined();
    expect(start.atoms.find((a) => a.id === "br")?.charge).toBeUndefined();
    expect(start.atoms.find((a) => a.id === "br")?.lonePairs).toBe(3);

    const cation = stepById(sn1, "sn1-2");
    expect(cation.atoms.find((a) => a.id === "c")?.charge).toBe("+");
    expect(cation.atoms.find((a) => a.id === "br")?.charge).toBe("−");
    expect(cation.atoms.find((a) => a.id === "br")?.lonePairs).toBe(4);
  });
});

describe("сравнение любых двух механизмов", () => {
  it("каждый механизм сравнивается с каждым: шагов = max(длин)", () => {
    for (const left of mechanismCatalog) {
      for (const right of mechanismCatalog) {
        const expected = Math.max(left.steps.length, right.steps.length);
        expect(compareStepCount(left, right)).toBe(expected);
        expect(pairMechanismSteps(left, right)).toHaveLength(expected);
        expect(pairMechanismSteps(right, left)).toHaveLength(expected);
      }
    }
  });

  it("пары симметричны: недостающий шаг остаётся null", () => {
    const ade = mechanismById("ade-propene-hbr")!;
    const sear = mechanismById("sear-nitration")!;
    const direct = pairMechanismSteps(ade, sear);
    const swapped = pairMechanismSteps(sear, ade);
    expect(direct).toHaveLength(4);
    expect(direct.map((p) => p.left?.id)).toEqual(["ade-1", "ade-2", "ade-3", "ade-4"]);
    expect(direct.map((p) => p.right?.id)).toEqual(["sear-1", "sear-2", "sear-3", "sear-4"]);
    expect(swapped.map((p) => p.right?.id)).toEqual(direct.map((p) => p.left?.id));
  });

  it("пара по умолчанию — SN1 и SN2, но выбираются и любые другие", () => {
    const fallback = defaultComparePair(mechanismCatalog)!;
    expect([fallback.left.id, fallback.right.id]).toEqual(["sn2", "sn1"]);

    const chosen = resolveComparePair(mechanismCatalog, "an-carbonyl", "sear-nitration")!;
    expect(chosen.left.id).toBe("an-carbonyl");
    expect(chosen.right.id).toBe("sear-nitration");

    const fallbackForUnknown = resolveComparePair(mechanismCatalog, "nope", "nope")!;
    expect(fallbackForUnknown.left.id).toBe("sn2");
    expect(fallbackForUnknown.right.id).toBe("sn1");

    expect(defaultComparePair([mechanismCatalog[0]])).toBeNull();
  });

  it("подсветка различий: что меняется только у одной стороны", () => {
    const sn2 = mechanismById("sn2")!;
    const sn1 = mechanismById("sn1")!;

    const first = stepPairDiff(sn2.steps[0], sn1.steps[0]);
    expect(first.leftOnly).toEqual([]);
    expect(first.rightOnly).toEqual([]);
    expect(first.shared).toEqual(["c–br рвётся"]);

    const second = stepPairDiff(sn2.steps[1], sn1.steps[1]);
    expect(second.leftOnly).toEqual(["c–o образуется"]);
    expect(second.rightOnly).toEqual([]);
  });
});


describe("E1: мономолекулярное элиминирование", () => {
  it("каталог отдаёт E1 с тремя шагами и типом elimination", () => {
    const e1 = mechanismById("e1");
    expect(e1).toBeDefined();
    expect(e1!.kind).toBe("elimination");
    expect(e1!.steps.length).toBeGreaterThanOrEqual(3);
    expect(e1!.steps.map((step) => step.id)).toEqual(["e1-1", "e1-2", "e1-3"]);
    expect(mechanismCatalog).toHaveLength(7);
  });

  it("шаг 1 рвёт C–Br и даёт карбокатион, шаг 3 замыкает π-связь", () => {
    const e1 = mechanismById("e1")!;
    const ionization = e1.steps[0];
    expect(ionization.atoms.find((a) => a.id === "br")?.charge).toBeUndefined();
    expect(ionization.bonds.find((b) => b.id === "c-br")?.status).toBe("breaking");

    const cation = e1.steps[1];
    expect(cation.atoms.find((a) => a.id === "c")?.charge).toBe("+");
    expect(cation.atoms.find((a) => a.id === "br")?.charge).toBe("−");
    expect(cation.atoms.find((a) => a.id === "br")?.lonePairs).toBe(4);
    // Основание снимает β-протон: рвётся C–H, пара уходит в связь C–CH₂.
    expect(cation.bonds.find((b) => b.id === "me1-h")?.status).toBe("breaking");
    const toPi = cation.arrows.find((a) => "bondId" in a.to && a.to.bondId === "c-me1");
    expect(toPi).toBeDefined();

    const product = e1.steps[2];
    expect(product.bonds.find((b) => b.id === "c-me1")?.order).toBe(2);
    expect(product.bonds.find((b) => b.id === "c-me1")?.status).toBe("forming");
    expect(product.atoms.some((a) => a.id === "h")).toBe(false);
  });

  it("энергопрофиль: не меньше четырёх точек и два горба с ямой катиона", () => {
    const e1 = mechanismById("e1")!;
    expect(e1.energy!.length).toBeGreaterThanOrEqual(4);
    expect(countHumps(e1.energy!)).toBe(2);
    // Между горбами — карбокатион: ниже обоих переходных состояний.
    const [, ts1, cation, ts2] = e1.energy!;
    expect(cation.energy).toBeLessThan(ts1.energy);
    expect(cation.energy).toBeLessThan(ts2.energy);
    expect(e1.energyNote).toContain("два горба");
  });

  it("E1 сравнивается с E2: пары шагов и пара по типу реакции", () => {
    const pair = resolveComparePair(mechanismCatalog, "e1", "e2")!;
    expect([pair.left.id, pair.right.id]).toEqual(["e1", "e2"]);

    const pairs = pairMechanismSteps(pair.left, pair.right);
    expect(pairs).toHaveLength(3);
    expect(pairs[0].left?.id).toBe("e1-1");
    expect(pairs[0].right?.id).toBe("e2-1");
    expect(pairs[2].left?.id).toBe("e1-3");
    // У E2 всего два шага — третья позиция остаётся пустой.
    expect(pairs[2].right).toBeNull();

    const byKind = comparePairForKind(mechanismCatalog, "elimination")!;
    expect([byKind.left.id, byKind.right.id]).toEqual(["e2", "e1"]);

    const substitution = comparePairForKind(mechanismCatalog, "substitution")!;
    expect([substitution.left.id, substitution.right.id]).toEqual(["sn2", "sn1"]);
  });

  it("SN2 не сломан: два шага, имя и пара по умолчанию", () => {
    const sn2 = mechanismById("sn2")!;
    expect(sn2.steps).toHaveLength(2);
    expect(sn2.name).toContain("SN2");
    expect(defaultComparePair(mechanismCatalog)!.left.id).toBe("sn2");

    const sn1 = mechanismById("sn1")!;
    const pairs = pairMechanismSteps(sn2, sn1);
    expect(pairs).toHaveLength(3);
    expect(pairs[1].left?.id).toBe("sn2-2");
    expect(pairs[1].right?.id).toBe("sn1-2");
  });
});
