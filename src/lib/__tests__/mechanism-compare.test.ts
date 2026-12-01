import { describe, expect, it } from "vitest";
import {
  bondDelta,
  compareCaption,
  compareStepCount,
  countHumps,
  energyShapeNote,
  hasEnergyProfile,
  mechanismById,
  pairMechanismSteps,
  shortMechanismName,
} from "@/lib/chemistry/mechanism";
import type { Mechanism } from "@/lib/chemistry/mechanism";

const sn2 = mechanismById("sn2")!;
const sn1 = mechanismById("sn1")!;

describe("сравнение механизмов: пары шагов", () => {
  it("пары идут по номеру шага, недостающий шаг — null", () => {
    const pairs = pairMechanismSteps(sn2, sn1);
    expect(pairs).toHaveLength(3);
    expect(pairs[0].left?.id).toBe("sn2-1");
    expect(pairs[0].right?.id).toBe("sn1-1");
    expect(pairs[1].left?.id).toBe("sn2-2");
    expect(pairs[2].left).toBeNull();
    expect(pairs[2].right?.id).toBe("sn1-3");
  });

  it("подписи общих кнопок нумеруются от единицы", () => {
    const pairs = pairMechanismSteps(sn2, sn1);
    expect(pairs.map((p) => p.label)).toEqual(["Шаг 1", "Шаг 2", "Шаг 3"]);
    expect(pairs.map((p) => p.number)).toEqual([1, 2, 3]);
    expect(pairs.map((p) => p.index)).toEqual([0, 1, 2]);
  });

  it("число шагов берётся по более длинному механизму и симметрично", () => {
    expect(compareStepCount(sn2, sn1)).toBe(3);
    expect(compareStepCount(sn1, sn2)).toBe(3);
    expect(compareStepCount(sn2, sn2)).toBe(2);
  });

  it("пары не зависят от порядка аргументов", () => {
    const direct = pairMechanismSteps(sn2, sn1);
    const swapped = pairMechanismSteps(sn1, sn2);
    expect(swapped.map((p) => p.right?.id)).toEqual(direct.map((p) => p.left?.id));
    expect(swapped.map((p) => p.left?.id)).toEqual(direct.map((p) => p.right?.id));
  });
});

describe("сравнение механизмов: изменившиеся связи", () => {
  it("на первом шаге нет «исчезло/появилось» — не с чем сравнивать", () => {
    const delta = bondDelta(null, sn2.steps[0]);
    expect(delta.vanished).toEqual([]);
    expect(delta.appeared).toEqual([]);
    expect(delta.breaking).toEqual(["c–br"]);
    expect(delta.forming).toEqual([]);
  });

  it("видит разрыв C–Br и появление C–O между шагами SN2", () => {
    const delta = bondDelta(sn2.steps[0], sn2.steps[1]);
    expect(delta.breaking).toEqual([]);
    expect(delta.forming).toEqual(["c–o"]);
    expect(delta.vanished).toEqual(["c–br"]);
    expect(delta.appeared).toEqual(["c–o"]);
  });

  it("у SN1 промежуточный шаг ничего не рвёт и не образует", () => {
    const delta = bondDelta(sn1.steps[0], sn1.steps[1]);
    expect(delta.breaking).toEqual([]);
    expect(delta.forming).toEqual([]);
    expect(delta.vanished).toEqual(["c–br"]);
    expect(delta.appeared).toEqual([]);
  });
});

describe("сравнение механизмов: энергопрофиль", () => {
  it("подписи профилей — учебные, из данных, а не из числа точек", () => {
    expect(energyShapeNote(sn2)).toBe("один горб");
    expect(energyShapeNote(sn1)).toBe("два горба и интермедиат");
    expect(compareCaption(sn2)).toBe("SN2 — один горб");
    expect(compareCaption(sn1)).toBe("SN1 — два горба и интермедиат");
  });

  it("считает горбы по точкам, если подписи нет", () => {
    expect(countHumps([{ energy: 0 }, { energy: 90 }, { energy: -20 }])).toBe(1);
    expect(
      countHumps([{ energy: 0 }, { energy: 90 }, { energy: 40 }, { energy: 80 }, { energy: 0 }]),
    ).toBe(2);
    expect(countHumps([{ energy: 0 }, { energy: -20 }])).toBe(0);
  });

  it("без energyNote подпись выводится из профиля", () => {
    const bare: Mechanism = { ...sn2, energyNote: undefined };
    expect(energyShapeNote(bare)).toBe("один горб");
    const flat = { ...bare, energy: [{ label: "a", energy: 0 }] };
    expect(energyShapeNote(flat)).toBe("");
    expect(compareCaption(flat)).toBe("SN2");
  });

  it("короткое имя — первая часть названия", () => {
    expect(shortMechanismName(sn2)).toBe("SN2");
    expect(shortMechanismName({ ...sn2, name: "без разделителя" })).toBe("без разделителя");
  });

  it("профиль есть только там, где задано больше одной точки", () => {
    expect(hasEnergyProfile(sn2)).toBe(true);
    expect(hasEnergyProfile(sn1)).toBe(true);
    expect(hasEnergyProfile({ ...sn2, energy: [{ label: "a", energy: 0 }] })).toBe(false);
    expect(hasEnergyProfile({ ...sn2, energy: undefined })).toBe(false);
  });
});
