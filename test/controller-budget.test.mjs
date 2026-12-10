/**
 * У-714. Бюджет LOC на контроллеры `use*.ts(x)` — 300 строк.
 *
 * A-01: бюджеты защищали `page.tsx` (тонкая обёртка) и компоненты, а вся
 * логика страницы уехала в контроллеры, которые росли без ограничения.
 * Здесь тот же приём, что в loc-budgets.json: существующие превышения
 * зафиксированы по факту и расти им нельзя, новые обязаны уложиться.
 *
 * Baseline обновляется осознанно: `node scripts/architecture-metrics.mjs
 * --write-controller-baseline` (он только добавляет текущие превышения).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { ROOT, readControllers } from "./lib/inventory.mjs";

const BUDGET = 300;
const BASELINE = "test/fixtures/controller-budgets.json";

async function readBaseline() {
  const raw = await readFile(path.join(ROOT, BASELINE), "utf8");
  return JSON.parse(raw);
}

test("новые контроллеры укладываются в 300 строк, старые не растут", async () => {
  const baseline = await readBaseline();
  const controllers = await readControllers();
  assert.ok(controllers.length >= 50, `контроллеров найдено ${controllers.length}`);

  const violations = [];
  for (const controller of controllers) {
    const allowed = baseline.budgets[controller.file];
    if (controller.loc <= BUDGET) continue;
    if (allowed === undefined) {
      violations.push(`${controller.file}: ${controller.loc} строк без baseline`);
      continue;
    }
    if (controller.loc > allowed) {
      violations.push(`${controller.file}: ${controller.loc} > baseline ${allowed}`);
    }
  }

  assert.deepEqual(
    violations,
    [],
    `бюджет контроллеров нарушен:\n${violations.join("\n")}\n` +
      "Разнесите контроллер; поднимать baseline можно только осознанно",
  );
});

test("baseline не содержит мёртвых и уже уложившихся контроллеров", async () => {
  const baseline = await readBaseline();
  const controllers = new Map((await readControllers()).map((item) => [item.file, item.loc]));
  const stale = [];

  for (const [file, allowed] of Object.entries(baseline.budgets)) {
    const loc = controllers.get(file);
    if (loc === undefined) stale.push(`${file}: файла больше нет`);
    else if (loc <= BUDGET) stale.push(`${file}: ${loc} ≤ ${BUDGET} — уберите из baseline`);
    else if (loc < allowed) {
      // Уменьшение — успех, но baseline должен это отражать, иначе «крыса» врёт.
      stale.push(`${file}: уменьшился до ${loc} (baseline ${allowed}) — перегенерируйте baseline`);
    }
  }

  assert.deepEqual(stale, [], `baseline устарел:\n${stale.join("\n")}`);
});

test("budget в baseline совпадает с бюджетом теста", async () => {
  const baseline = await readBaseline();
  assert.equal(baseline.budget, BUDGET, "бюджет в файле разошёлся с тестом");
});
