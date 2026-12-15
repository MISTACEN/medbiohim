import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * У-816: тип `ordering` («расположите в порядке») доведён до базы.
 *
 * Регулярки по исходнику: проверяем, что список допустимых типов админского
 * редактора включает ordering и есть своя ветка валидации (2..30 элементов,
 * эталон — цифры 1..N каждая по разу, диапазон проверяется).
 */
test("ordering есть в списке типов и имеет свою проверку", async () => {
  const source = await readFile(path.join(ROOT, "src/routes/admin/questions.ts"), "utf8");
  assert.match(source, /\["mcq","open","problem","theory","practical","matching","short_answer","long_answer","ordering"\]\.includes\(type\)/);
  assert.match(source, /type === "ordering"/);
  assert.match(source, /цифры 1\.\./);
  assert.match(source, /Number\(digit\) >= 1 && Number\(digit\) <= options\.length/);
});
