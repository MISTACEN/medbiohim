/**
 * У-642. Контракт регресс-набора трёх самых дорогих сценариев.
 *
 * Проверяет, что `e2e/regression-expensive.spec.ts` действительно содержит
 * три сценария (практика, экзамен, ДЗ), что они пропускаются без стенда и
 * не содержат захардкоженных учётных данных.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { ROOT } from "./lib/inventory.mjs";

const SPEC = path.join(ROOT, "e2e", "regression-expensive.spec.ts");
const CHECKLIST = path.join(ROOT, "test", "e2e-regression-checklist.md");

async function specText() {
  return readFile(SPEC, "utf8");
}

test("У-642: три дорогих сценария — практика, экзамен, ДЗ", async () => {
  const text = await specText();
  const titles = [...text.matchAll(/^\s*test\(\s*"([^"]+)"/gm)].map((match) => match[1]);
  assert.equal(titles.length, 3, `сценариев в спеке: ${titles.length}`);
  assert.ok(titles.some((title) => /практик/i.test(title)), "нет сценария практики");
  assert.ok(titles.some((title) => /экзамен/i.test(title)), "нет сценария экзамена");
  assert.ok(titles.some((title) => /ДЗ/i.test(title)), "нет сценария ДЗ");
});

test("У-642: без стенда и QA-аккаунта сценарии пропускаются", async () => {
  const text = await specText();
  assert.match(text, /test\.skip\(!STAND/, "нет skip без стенда");
  assert.match(text, /test\.skip\(!HAS_STUDENT/, "нет skip без QA-аккаунта");
  assert.match(text, /from "\.\/lib\/auth"/, "креды должны приходить из общего auth-хелпера");
});

test("У-642: в спеке нет захардкоженных паролей и e-mail", async () => {
  const text = await specText();
  assert.doesNotMatch(text, /password\s*[:=]\s*["'][^"']+["']/i, "похоже на пароль в коде");
  assert.doesNotMatch(text, /[a-z0-9._%+-]+@medbiohim\.test/i, "e-mail QA-аккаунта в коде");
});

test("У-642: спек упомянут в чек-листе деплоя (R-09…R-11)", async () => {
  const checklist = await readFile(CHECKLIST, "utf8");
  assert.match(checklist, /e2e\/regression-expensive\.spec\.ts/, "спека нет в чек-листе");
  const rows = checklist.split(/\r?\n/).filter((line) => /^\|\s*R-(09|10|11)\s*\|/.test(line));
  assert.equal(rows.length, 3, `строк R-09…R-11: ${rows.length}`);
  assert.ok(rows.every((line) => line.includes("e2e/regression-expensive.spec.ts")), "R-09…R-11 должны ссылаться на дорогой спек");
});
