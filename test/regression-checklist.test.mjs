/**
 * У-643. Чек-лист 12 сценариев не должен гнить.
 *
 * Документ `test/e2e-regression-checklist.md` — единственный список того,
 * что прогоняется после деплоя. Здесь проверяется его целостность:
 *  - ровно 12 строк R-xx без дублей;
 *  - каждая «авто»-строка ссылается на существующий e2e-spec;
 *  - каждый существующий spec упомянут в чек-листе (иначе он «забыт»);
 *  - ручные сценарии помечены «ручной» и не притворяются автотестом.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import { ROOT } from "./lib/inventory.mjs";

const CHECKLIST = path.join(ROOT, "test", "e2e-regression-checklist.md");

async function rows() {
  const text = await readFile(CHECKLIST, "utf8");
  return text
    .split("\n")
    .filter((line) => /^\|\s*R-\d{2}\s*\|/.test(line))
    .map((line) => line.split("|").map((cell) => cell.trim()).slice(1, -1))
    .map(([id, title, kind, spec]) => ({ id, title, kind, spec }));
}

test("в чек-листе ровно 12 сценариев без дублей", async () => {
  const list = await rows();
  assert.equal(list.length, 12, `строк в чек-листе: ${list.length}`);
  const ids = list.map((row) => row.id);
  assert.deepEqual([...new Set(ids)].sort(), ids.sort(), "ID повторяются");
  assert.deepEqual(
    ids.sort(),
    Array.from({ length: 12 }, (_, index) => `R-${String(index + 1).padStart(2, "0")}`).sort(),
    "нумерация R-01…R-12 нарушена",
  );
});

test("каждая авто-строка ссылается на существующий spec", async () => {
  for (const row of await rows()) {
    if (row.kind !== "авто") continue;
    assert.match(row.spec, /^e2e\/.+\.spec\.ts$/, `${row.id}: ожидается путь к spec, получено «${row.spec}»`);
    const text = await readFile(path.join(ROOT, row.spec), "utf8").catch(() => null);
    assert.ok(text, `${row.id}: файл ${row.spec} не найден`);
    assert.match(text, /test\(|test\.describe\(/, `${row.id}: в ${row.spec} нет тестов`);
  }
});

test("каждый e2e-spec упомянут в чек-листе", async () => {
  const text = await readFile(CHECKLIST, "utf8");
  const specs = (await readdir(path.join(ROOT, "e2e"))).filter((name) => name.endsWith(".spec.ts"));
  const forgotten = specs.map((name) => name).filter((name) => !text.includes(name));
  assert.deepEqual(forgotten, [], `спеки вне чек-листа: ${forgotten.join(", ")}`);
});

test("ручные сценарии честно помечены и не имеют автотеста", async () => {
  const manual = (await rows()).filter((row) => row.kind === "ручной");
  assert.ok(manual.length >= 1, "нет ни одного ручного сценария — покрытие притворяется полным");
  for (const row of manual) {
    assert.ok(!row.spec || row.spec === "—", `${row.id}: у ручного сценария указан автотест`);
  }
});
