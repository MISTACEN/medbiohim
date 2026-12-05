import { describe, expect, it } from "vitest";

import { readReaction, stoichiometry } from "@/lib/chemistry/stoichiometry";

/**
 * Три обязательных сценария панели «Стехиометрия»:
 * 1) H2 + O2 → H2O, 4 г H2 дают ≈ 36 г воды (точнее 35,75 г по средним
 *    атомным массам H = 1,008 и O = 15,999);
 * 2) недостаток реагента — выход считает лимитирующий, а не первый в списке;
 * 3) несбалансированное уравнение отклоняется, а не считается молча.
 */
const WATER = "H2 + O2 -> H2O";

describe("стехиометрия по массе", () => {
  it("считает массу воды по 4 г водорода и показывает шаги", () => {
    const result = stoichiometry({ equation: WATER, known: [{ formula: "H2", mass: 4 }], target: "H2O" });

    // 2 H2 + O2 -> 2 H2O; n(H2) = 4 / 2,016 = 1,984 моль → n(H2O) = 1,984 моль
    expect(result.balanced).toBe("2 H2 + O2 -> 2 H2O");
    expect(result.coefficientsFromInput).toBe(false);
    expect(result.limiting).toBe("H2");
    expect(result.known[0].molarMass).toBeCloseTo(2.016, 3);
    expect(result.known[0].moles).toBeCloseTo(1.984, 3);
    expect(result.target.moles).toBeCloseTo(1.984, 3);
    expect(result.target.molarMass).toBeCloseTo(18.015, 3);
    // 35,75 г; «около 36 г» — округление до целых
    expect(result.target.mass).toBeCloseTo(36, 0);
    expect(result.target.mass).toBeCloseTo(35.75, 1);

    // Обязательные шаги методики: M(B), n = m/M, коэффициенты, m = n·M
    const text = result.steps.join("\n");
    expect(text).toMatch(/M\(H2\) = 2·1,008 = 2,016 г\/моль/);
    expect(text).toMatch(/n\(H2\) = m\/M = 4 \/ 2,016 = 1,984 моль/);
    expect(text).toMatch(/по коэффициентам: n\(H2O\) = \(2\/2\)·n\(H2\) = 1,984 моль/);
    expect(text).toMatch(/M\(H2O\) = 2·1,008 \+ 1·15,999 = 18,015 г\/моль/);
    expect(text).toMatch(/m\(H2O\) = n·M = 1,984 · 18,015 = 35,744 г/);
    expect(result.steps[result.steps.length - 1]).toMatch(/^Ответ: m\(H2O\) =/);
    expect(result.warnings).toEqual([]);
  });

  it("ограничивает выход недостающим реагентом, а не первым введённым", () => {
    // n(H2) = 1,984 моль → ξ = 0,992; n(O2) = 8 / 31,998 = 0,250 моль → ξ = 0,250.
    // Лимитирует кислород: воды 0,500 моль = 9,008 г, водород остаётся в избытке.
    const result = stoichiometry({
      equation: WATER,
      known: [
        { formula: "H2", mass: 4 },
        { formula: "O2", mass: 8 },
      ],
      target: "H2O",
    });

    expect(result.limiting).toBe("O2");
    expect(result.extent).toBeCloseTo(0.25, 3);
    expect(result.target.moles).toBeCloseTo(0.5, 3);
    expect(result.target.mass).toBeCloseTo(9.008, 2);

    const hydrogen = result.known.find((item) => item.formula === "H2");
    const oxygen = result.known.find((item) => item.formula === "O2");
    expect(hydrogen?.excess).toBe(true);
    expect(oxygen?.excess).toBe(false);
    expect(hydrogen?.consumedMass).toBeCloseTo(1.008, 3);
    expect(hydrogen?.excessMass).toBeCloseTo(2.992, 3);

    expect(result.steps.join("\n")).toContain("Лимитирует O2");
    expect(result.warnings.join("\n")).toContain("H2 в избытке");
  });

  it("отклоняет несбалансированное уравнение с коэффициентами", () => {
    expect(() =>
      stoichiometry({ equation: "2H2 + O2 -> H2O", known: [{ formula: "H2", mass: 4 }], target: "H2O" }),
    ).toThrow(/не сбалансировано: H: 4 слева, 2 справа/);
  });

  it("отклоняет уравнение, которое нельзя уравнять в положительных коэффициентах", () => {
    // Натрия нет слева — нуль-пространство требует нулевого коэффициента.
    expect(() =>
      stoichiometry({ equation: "H2 + O2 -> H2O + Na", known: [{ formula: "H2", mass: 4 }], target: "H2O" }),
    ).toThrow(/Не удалось подобрать положительные коэффициенты|не сбалансировано|вырождена/);
  });

  it("принимает корректные коэффициенты из условия", () => {
    const result = stoichiometry({ equation: "2H2 + O2 -> 2H2O", known: [{ formula: "H2", mass: 4 }], target: "H2O" });
    expect(result.coefficientsFromInput).toBe(true);
    expect(result.target.mass).toBeCloseTo(35.75, 1);
  });

  it("соблюдает стехиометрию на другой реакции", () => {
    // Fe2O3 + 2 Al -> 2 Fe + Al2O3; 16 г Fe2O3 (0,1002 моль) → 0,2004 моль Fe ≈ 11,2 г
    const result = stoichiometry({
      equation: "Fe2O3 + Al -> Fe + Al2O3",
      known: [{ formula: "Fe2O3", mass: 16 }],
      target: "Fe",
    });
    expect(result.target.moles).toBeCloseTo(0.2004, 3);
    expect(result.target.mass).toBeCloseTo(11.19, 1);
  });

  it("объясняет, почему масса не может быть найдена", () => {
    expect(() => stoichiometry({ equation: WATER, known: [{ formula: "O2", mass: 8 }], target: "H2O2" })).toThrow(
      /не продукт этой реакции/,
    );
    expect(() => stoichiometry({ equation: WATER, known: [{ formula: "Na", mass: 8 }], target: "H2O" })).toThrow(
      /нет среди реагентов/,
    );
    expect(() => stoichiometry({ equation: WATER, known: [], target: "H2O" })).toThrow(/массу хотя бы одного/);
    // Взяли массу продукта вместо реагента — подсказка, что искать надо от реагента.
    expect(() =>
      stoichiometry({ equation: "CaCO3 -> CaO + CO2", known: [{ formula: "CaO", mass: 56 }], target: "CO2" }),
    ).toThrow(/— продукт. Задайте массу реагента/);
    expect(() => readReaction("H2 O2 H2O")).toThrow(/знак реакции/);
  });
});
