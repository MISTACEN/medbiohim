import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import {
  checkFormula,
  checkBrackets,
  extractFormulaCandidates,
  checkTextFormulas,
  valenceWarning,
} from "../src/lib/chemistry/formula-check.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

const issueTypes = (result) => result.issues.map((issue) => issue.type);
const errorsOf = (result) => result.issues.filter((issue) => issue.severity === "error");

/* -------------------------------------------------------------------------- */
/* Валидные формулы разбираются, масса считается                              */
/* -------------------------------------------------------------------------- */

test("валидные формулы разбираются и имеют ненулевую массу", () => {
  const cases = [
    ["H2O", 18.015, { H: 2, O: 1 }],
    ["C6H12O6", 180.156, { C: 6, H: 12, O: 6 }],
    ["Ca(OH)2", 74.092, { Ca: 1, O: 2, H: 2 }],
    ["KMnO4", 158.032, { K: 1, Mn: 1, O: 4 }],
    ["Fe2(SO4)3", 399.858, { Fe: 2, S: 3, O: 12 }],
    ["C2H5OH", 46.069, { C: 2, H: 6, O: 1 }],
  ];
  for (const [formula, mass, elements] of cases) {
    const result = checkFormula(formula);
    assert.equal(result.ok, true, `${formula}: не должно быть ошибок (${JSON.stringify(result.issues)})`);
    assert.equal(result.mass, mass, `${formula}: масса`);
    assert.deepEqual(result.elements, elements, `${formula}: состав`);
  }
});

test("подстрочные индексы и ионы разбираются как формулы", () => {
  const water = checkFormula("C₂H₆O");
  assert.equal(water.ok, true);
  assert.equal(water.mass, 46.069);

  const iron = checkFormula("[Fe3+]");
  assert.equal(iron.ok, true);
  assert.equal(iron.charge, 3);

  const sulfate = checkFormula("[SO4 2-]");
  assert.equal(sulfate.ok, true);
  assert.equal(sulfate.charge, -2);

  const unicodeSulfate = checkFormula("SO₄²⁻");
  assert.equal(unicodeSulfate.ok, true);
  assert.equal(unicodeSulfate.charge, -2);
  assert.deepEqual(unicodeSulfate.elements, { S: 1, O: 4 });

  const nitrate = checkFormula("NO₃⁻");
  assert.equal(nitrate.ok, true);
  assert.equal(nitrate.charge, -1);

  assert.equal(checkFormula("Na⁺").charge, 1);
  assert.equal(checkFormula("Cl⁻").charge, -1);
});

/* -------------------------------------------------------------------------- */
/* Ошибки: омоглифы, скобки, нераспарсенное, нулевая масса                    */
/* -------------------------------------------------------------------------- */

test("кириллические омоглифы в формуле ловятся как ошибка", () => {
  const water = checkFormula("Н₂О"); // Н и О кириллицей
  assert.equal(water.ok, false);
  assert.ok(issueTypes(water).includes("homoglyph"));
  assert.equal(water.normalized, "H2O");
  assert.equal(water.mass, 18.015);
  assert.match(water.issues[0].message, /омоглиф/);

  const acetic = checkFormula("СН₃СООН"); // все буквы кириллицей
  assert.ok(issueTypes(acetic).includes("homoglyph"));
  assert.equal(acetic.normalized, "CH3COOH");
  assert.equal(acetic.mass, 60.052);

  const oxide = checkFormula("Р₂О₅");
  assert.ok(issueTypes(oxide).includes("homoglyph"));
  assert.equal(oxide.normalized, "P2O5");

  // Смешанная запись: латинские C,l и кириллическая Н.
  const mixed = checkFormula("НCl");
  assert.ok(issueTypes(mixed).includes("homoglyph"));
  assert.equal(mixed.normalized, "HCl");
});

test("незакрытые и лишние скобки — отдельный тип ошибки bracket", () => {
  const open = checkFormula("Ca(OH2");
  assert.equal(open.ok, false);
  assert.ok(issueTypes(open).includes("bracket"));
  assert.match(open.issues.find((issue) => issue.type === "bracket").message, /не закрыта скобка/);

  const extra = checkFormula("CH2CO)2O");
  assert.equal(extra.ok, false);
  assert.ok(issueTypes(extra).includes("bracket"));
  assert.match(extra.issues.find((issue) => issue.type === "bracket").message, /лишняя закрывающая/);

  assert.equal(checkBrackets("Ca(OH)2").ok, true);
  assert.equal(checkBrackets("K4[Fe(CN)6]").ok, true);
  assert.equal(checkBrackets("((CH2)").ok, false);
});

test("нераспарсенная формула получает ошибку unparsed", () => {
  const zeroIndex = checkFormula("CH0");
  assert.equal(zeroIndex.ok, false);
  assert.ok(issueTypes(zeroIndex).includes("unparsed"));

  const weird = checkFormula("K₂Cr₂O₇(H⁺)");
  assert.equal(weird.ok, false);
  assert.ok(issueTypes(weird).includes("unparsed"));
});

test("формула с элементом вне MASSES даёт zero-mass", () => {
  const palladium = checkFormula("Og");
  assert.equal(palladium.ok, false);
  assert.ok(issueTypes(palladium).includes("zero-mass"));
  assert.equal(palladium.mass, 0);
  assert.match(palladium.issues.find((issue) => issue.type === "zero-mass").message, /MASSES/);
});

/* -------------------------------------------------------------------------- */
/* Warning по валентности                                                     */
/* -------------------------------------------------------------------------- */

test("нечётная сумма валентностей даёт warning, но не ошибку", () => {
  const methyl = checkFormula("C2H5");
  assert.equal(methyl.ok, true, "warning не должен делать формулу ошибочной");
  assert.ok(issueTypes(methyl).includes("valence"));
  assert.equal(methyl.issues[0].severity, "warning");

  const ethane = checkFormula("C2H6");
  assert.equal(ethane.ok, true);
  assert.ok(!issueTypes(ethane).includes("valence"));

  // Ион: чётность сверяется с зарядом, NH4+ корректен.
  const ammonium = checkFormula("NH4+");
  assert.equal(ammonium.charge, 1);
  assert.ok(!issueTypes(ammonium).includes("valence"));

  // Элемент с переменной валентностью проверку не получает.
  assert.equal(valenceWarning({ Fe: 1, O: 1 }, 0), null);
  assert.match(valenceWarning({ C: 2, H: 5 }, 0), /нечётная сумма валентностей/);
});

/* -------------------------------------------------------------------------- */
/* Извлечение кандидатов из текста банка                                      */
/* -------------------------------------------------------------------------- */

test("из текста извлекаются формулы и не извлекаются слова, римские цифры и коэффициенты", () => {
  const text =
    "Реакция: 2 H2O + CH₃–CH₂–OH → CH₃CH₂ONa + H₂↑; соль Ca(OH)2 и K4[Fe(CN)6]. " +
    "РНК, СССР, ОК, II, IV — не формулы; пары (CH₃CO)₂O.";
  const tokens = extractFormulaCandidates(text);

  for (const expected of ["H2O", "CH₃-CH₂-OH", "CH₃CH₂ONa", "H₂", "Ca(OH)2", "K4[Fe(CN)6]", "(CH₃CO)₂O"]) {
    assert.ok(tokens.includes(expected), `не найден токен ${expected} в ${JSON.stringify(tokens)}`);
  }
  assert.ok(!tokens.includes("2H2O"), "коэффициент 2H2O не формула");
  assert.ok(!tokens.includes("РНК"), "аббревиатура РНК не формула");
  assert.ok(!tokens.includes("II"), "римская цифра II не формула");
  assert.ok(!tokens.includes("ОК"), "ОК не формула");

  // Структурная запись со связями нормализуется и проверяется целиком.
  const results = checkTextFormulas(text);
  const parsed = results.find((result) => result.input === "Ca(OH)2");
  assert.equal(parsed.ok, true);
  assert.equal(parsed.mass, 74.092);
});

test("структурная запись с дефисами и двойными связями не даёт ложных ошибок", () => {
  for (const formula of ["CH₃–CH₂–CH₃", "CH₂=CH–CH₃", "(CH₃CO)₂O", "(-CH₂-)₂", "K4[Fe(CN)6]"]) {
    const result = checkFormula(formula);
    assert.equal(result.ok, true, `${formula}: ${JSON.stringify(result.issues)}`);
  }
});

/* -------------------------------------------------------------------------- */
/* CLI: --dry читает банки и ничего не меняет                                 */
/* -------------------------------------------------------------------------- */

test("validate_formulas.mjs --dry печатает сводку и не меняет банки", () => {
  const files = [
    "public/content/portals/mc-chem-book-3-10.json",
    "data/chemistry/book-part1.json",
  ];
  const hashOf = (relative) =>
    createHash("sha256").update(readFileSync(path.join(ROOT, relative))).digest("hex");
  const before = Object.fromEntries(files.map((file) => [file, hashOf(file)]));

  const run = spawnSync(process.execPath, ["tools/chem/validate_formulas.mjs", "--dry"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.equal(run.status, 0, `stderr: ${run.stderr}`);
  assert.match(run.stdout, /dry-run/);
  assert.match(run.stdout, /файлов: \d+/);
  assert.match(run.stdout, /формул проверено: \d+ вхождений, \d+ уникальных/);
  assert.match(run.stdout, /homoglyph: \d+/);
  assert.match(run.stdout, /bracket: \d+/);
  assert.match(run.stdout, /unparsed: \d+/);
  assert.match(run.stdout, /zero-mass: \d+/);
  assert.match(run.stdout, /valence: \d+/);
  assert.match(run.stdout, /примеры \(/);

  for (const file of files) {
    assert.equal(hashOf(file), before[file], `${file} не должен изменяться`);
  }
});

test("validate_formulas.mjs --apply отклоняется", () => {
  const run = spawnSync(process.execPath, ["tools/chem/validate_formulas.mjs", "--apply"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /--apply не поддерживается/);
});
