/**
 * У-795: анти-списывание в контрольном режиме и на экзамене — порядок вопросов
 * случайный (даже при count=all), варианты перемешиваются в снимке попытки.
 * Явный sequential сохраняет порядок банка.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { shuffleAttemptRows } from "../../../integrations/cloudflare-api/src/planner.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLANNER = path.resolve(HERE, "../../../integrations/cloudflare-api/src/planner.js");

test("shuffleAttemptRows — перестановка без потерь и без мутации исходника", () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({ id: "q-" + i }));
  const snapshot = rows.map((r) => r.id).join(",");
  const shuffled = shuffleAttemptRows(rows);
  assert.equal(rows.map((r) => r.id).join(","), snapshot, "исходный массив не тронут");
  assert.deepEqual(shuffled.map((r) => r.id).sort(), snapshot.split(",").sort(), "все элементы на месте");
});

test("shuffleAttemptRows — детерминирован при подменённом random", () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ id: i }));
  let seed = 42;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const first = shuffleAttemptRows(rows, rand).map((r) => r.id);
  assert.notDeepEqual(first, rows.map((r) => r.id), "порядок действительно другой");
  assert.deepEqual([...first].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("контроль и экзамен перемешивают порядок вопросов, sequential — нет", async () => {
  const source = await readFile(PLANNER, "utf8");
  assert.match(source, /const STRICT_EXPERIENCES = new Set\(\["control", "exam"\]\)/);
  assert.match(source, /const ordered = strictMode && mode !== "sequential" \? shuffleAttemptRows\(usable\) : usable;/);
  assert.match(source, /ids = ordered\.map\(\(row\) => row\.id\);/);
  // Варианты по-прежнему перемешиваются в снимке попытки.
  assert.match(source, /shuffleQuestionOptions\(normalizeQuestion\(\{/);
});
