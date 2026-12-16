import { describe, expect, it } from "vitest";

import { chainSubstances, checkChain, checkChainLink, parseChain } from "@/lib/chemistry/chain";

describe("разбор цепочки превращений", () => {
  it("выделяет переходы и условия над стрелками", () => {
    const parsed = parseChain("CH4 —(Cl2, hv)→ CH3Cl —(NaOH, H2O)→ CH3OH —[Cu, t°]→ HCHO");
    expect(parsed.problems).toEqual([]);
    expect(parsed.links).toHaveLength(3);
    expect(parsed.links[0]).toMatchObject({ index: 1, from: "CH4", to: "CH3Cl", conditions: "Cl2, hv" });
    expect(parsed.links[0].conditionItems).toEqual(["Cl2", "hv"]);
    expect(parsed.links[1]).toMatchObject({ from: "CH3Cl", to: "CH3OH", conditions: "NaOH, H2O" });
    expect(parsed.links[2]).toMatchObject({ from: "CH3OH", to: "HCHO", conditions: "Cu, t°" });
  });

  it("не путает дефисы конденсированной формулы со стрелкой", () => {
    const parsed = parseChain("CH3-CH2-OH → CH3CHO");
    expect(parsed.links).toHaveLength(1);
    expect(parsed.links[0]).toMatchObject({ from: "CH3-CH2-OH", to: "CH3CHO", conditions: "" });
    expect(chainSubstances("CH4 -> CH3Cl -> CH3OH")).toEqual(["CH4", "CH3Cl", "CH3OH"]);
  });

  it("возвращает понятную проблему для строки без стрелок", () => {
    const parsed = parseChain("CH4");
    expect(parsed.links).toEqual([]);
    expect(parsed.problems[0]).toMatch(/не найдено ни одной стрелки/);
  });

  it("понимает юникод-индексы и стрелку «->»", () => {
    const parsed = parseChain("CH₄ -> CH₃Cl");
    expect(parsed.links[0]).toMatchObject({ from: "CH₄", to: "CH₃Cl" });
  });
});

describe("проверка цепочки по уравнениям", () => {
  const chain = "CH4 —(Cl2, hv)→ CH3Cl —(NaOH, H2O)→ CH3OH";

  it("засчитывает всю цепочку, когда уравнения уравнены и вещества на месте", () => {
    const result = checkChain(chain, [
      { equation: "CH4 + Cl2 -> CH3Cl + HCl", conditions: "hv" },
      { equation: "CH3Cl + NaOH -> CH3OH + NaCl", conditions: "H2O" },
    ]);
    expect(result.ok).toBe(true);
    expect(result.failed).toBe(0);
    expect(result.steps).toHaveLength(2);
    expect(result.summary).toMatch(/Все переходы цепочки верны \(2 из 2\)/);
  });

  it("объясняет неверный коэффициент: какой элемент не сошёлся", () => {
    const result = checkChain(chain, [
      "CH4 + Cl2 -> CH3Cl + 2HCl",
      { equation: "CH3Cl + NaOH -> CH3OH + NaCl", conditions: "H2O" },
    ]);
    expect(result.ok).toBe(false);
    const first = result.steps[0];
    expect(first.ok).toBe(false);
    expect(first.problems.join(" ")).toMatch(/водород \(H\): слева 4, справа 5/);
    expect(result.failed).toBe(1);
  });

  it("ловит подмену продукта перехода", () => {
    const result = checkChain("CH4 → CH3OH", ["CH4 + H2O -> CO2 + H2"]);
    expect(result.ok).toBe(false);
    expect(result.steps[0].problems.join(" ")).toMatch(/Справа нет продукта перехода — «CH3OH»/);
  });

  it("сообщает о незаполненном переходе и не роняет проверку остальных", () => {
    const result = checkChain(chain, ["", { equation: "CH3Cl + NaOH -> CH3OH + NaCl", conditions: "H2O" }]);
    expect(result.steps[0].ok).toBe(false);
    expect(result.steps[0].problems[0]).toMatch(/Переход 1 не заполнен/);
    expect(result.steps[1].ok).toBe(true);
    expect(result.failed).toBe(1);
  });

  it("требует отразить условия стрелки, если они заданы", () => {
    const noHv = checkChain("CH4 —(hv)→ CH3Cl", ["CH4 + Cl2 -> CH3Cl + HCl"]);
    expect(noHv.ok).toBe(false);
    expect(noHv.steps[0].problems.join(" ")).toMatch(/Не отражены условия стрелки: hv/);

    const withHv = checkChain("CH4 —(hv)→ CH3Cl", [{ equation: "CH4 + Cl2 -> CH3Cl + HCl", conditions: "hv" }]);
    expect(withHv.ok).toBe(true);

    const skipped = checkChain("CH4 —(hv)→ CH3Cl", ["CH4 + Cl2 -> CH3Cl + HCl"], { checkConditions: false });
    expect(skipped.ok).toBe(true);
  });

  it("принимает строку уравнений через «;»", () => {
    const result = checkChain(chain, "CH4 + Cl2 -> CH3Cl + HCl (hv); CH3Cl + NaOH -> CH3OH + NaCl (H2O)");
    expect(result.steps).toHaveLength(2);
    // Скобки с условиями внутри уравнения разбор формул не принимает — это честная ошибка шага, а не падение.
    expect(result.steps[0].ok).toBe(false);
    expect(result.steps[0].problems.join(" ")).toMatch(/Не удалось разобрать формулу/);
  });

  it("проверяет одно звено цепочки через checkChainLink", () => {
    const parsed = parseChain(chain);
    const ok = checkChainLink(parsed.links[0], "CH4 + Cl2 -> CH3Cl + HCl", "hv");
    expect(ok.ok).toBe(true);
    const bad = checkChainLink(parsed.links[0], "CH4 + Cl2 -> CCl4 + HCl", "hv");
    expect(bad.ok).toBe(false);
  });
});
