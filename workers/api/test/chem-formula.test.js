// Разбор SMILES: формула и масса нужны конструктору формул, чтобы отвечать
// без внешних сервисов.
import test from "node:test";
import assert from "node:assert/strict";
import { parseSmiles, parseFormula, formatFormula, molarMass } from "../src/lib/chem-formula.ts";

test("простые углеводороды и спирты", () => {
  assert.equal(parseSmiles("C").formula, "CH4");
  assert.equal(parseSmiles("CC").formula, "C2H6");
  assert.equal(parseSmiles("CCO").formula, "C2H6O");
  assert.equal(parseSmiles("c1ccccc1").formula, "C6H6");
  assert.equal(parseSmiles("CC(=O)O").formula, "C2H4O2");
  assert.equal(parseSmiles("OC(=O)c1ccccc1O").formula, "C7H6O3");
});

test("двухбуквенный символ берётся только если это элемент", () => {
  // «Oc1ccccc1» — кислород и кольцо, а не элемент «Oc».
  assert.equal(parseSmiles("Oc1ccccc1").formula, "C6H6O");
  assert.equal(parseSmiles("CC(=O)Oc1ccccc1C(=O)O").formula, "C9H8O4"); // аспирин
  assert.equal(parseSmiles("c1ccccc1C(=O)O").formula, "C7H6O2"); // бензойная
  assert.equal(parseSmiles("CC(=O)Cl").formula, "C2H3ClO"); // ацетилхлорид: Cl — элемент
});

test("гетероатомы, скобки и заряды", () => {
  assert.equal(parseSmiles("CCN").formula, "C2H7N");
  assert.equal(parseSmiles("C[NH3+]").formula, "CH6N");
  assert.equal(parseSmiles("CC(Cl)=O").formula, "C2H3ClO");
  assert.equal(parseSmiles("O=S(=O)(O)O").formula, "H2O4S");
});

test("молярная масса считается по таблице", () => {
  assert.equal(parseSmiles("CCO").mass, 46.069);
  assert.ok(Math.abs(molarMass({ C: 6, H: 12, O: 6 }) - 180.156) < 0.01);
});

test("формула по записи вещества", () => {
  assert.equal(parseFormula("C6H12O6").formula, "C6H12O6");
  assert.equal(parseFormula("Ca(OH)2").formula, "CaH2O2");
  assert.equal(formatFormula({ O: 2, C: 1, H: 6 }), "CH6O2");
  assert.equal(parseFormula("H2SO4").formula, "H2O4S");
});

test("пустая строка не ломает разбор", () => {
  assert.equal(parseSmiles("").formula, "");
  assert.equal(parseSmiles("").mass, 0);
});
