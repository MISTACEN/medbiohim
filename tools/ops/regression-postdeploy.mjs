#!/usr/bin/env node
/**
 * Пак 27 / У-643: прогон чек-листа из 12 сценариев после деплоя.
 *
 * Один вход для здорового ритуала: проверяет целостность чек-листа
 * (`test/e2e-regression-checklist.md`), печатает матрицу R-01…R-12 и
 * собирает e2e-спеки (`playwright --list`), чтобы «забытый» спек был виден
 * до запуска. Живой прогон делает CI/человек с учётками — скрипт не пишет
 * в прод и не требует секретов.
 *
 * Запуск:
 *   node tools/ops/regression-postdeploy.mjs
 *   node tools/ops/regression-postdeploy.mjs --list-only
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  "../..",
);
const LIST_ONLY = process.argv.includes("--list-only");
const CHECKLIST = path.join(ROOT, "test", "e2e-regression-checklist.md");

if (!existsSync(CHECKLIST)) {
  console.error(`✖ нет чек-листа: ${CHECKLIST}`);
  process.exit(1);
}

const text = readFileSync(CHECKLIST, "utf8");
const rows = text
  .split(/\r?\n/)
  .filter((line) => /^\|\s*R-\d{2}\s*\|/.test(line))
  .map((line) => line.split("|").map((cell) => cell.trim()).slice(1, -1))
  .map(([id, title, kind, spec, when]) => ({ id, title, kind, spec, when }));

console.log("== У-643. Чек-лист 12 сценариев после деплоя ==\n");
console.log(`| ID | Сценарий | Тип | Автотест | Когда |`);
console.log(`| --- | --- | --- | --- | --- |`);
for (const row of rows) {
  console.log(`| ${row.id} | ${row.title} | ${row.kind} | ${row.spec} | ${row.when} |`);
}
console.log(`\nсценариев: ${rows.length}; авто: ${rows.filter((row) => row.kind === "авто").length}; ручных: ${rows.filter((row) => row.kind === "ручной").length}`);

let ok = rows.length === 12;

console.log("\n== Целостность чек-листа (node --test) ==\n");
if (!LIST_ONLY) {
  try {
    const out = execFileSync(process.execPath, ["--test", "test/regression-checklist.test.mjs"], {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 60_000,
    });
    const pass = (out.match(/ℹ pass (\d+)/) || [])[1] || "?";
    const fail = (out.match(/ℹ fail (\d+)/) || [])[1] || "?";
    console.log(`test/regression-checklist.test.mjs: pass ${pass}, fail ${fail}`);
    if (Number(fail) !== 0) ok = false;
  } catch (error) {
    console.log(`✖ test/regression-checklist.test.mjs упал: ${String(error.stdout || error.message).slice(0, 400)}`);
    ok = false;
  }
}

console.log("\n== E2E-спеки (playwright --list) ==\n");
try {
  const out = execFileSync("npx", ["playwright", "test", "--list"], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 120_000,
    shell: process.platform === "win32",
  });
  const total = (out.match(/Total: (\d+) tests? in (\d+) files?/) || []).slice(1);
  const expensive = out.split(/\r?\n/).filter((line) => line.includes("regression-expensive.spec.ts"));
  console.log(`собрано тестов: ${total[0] ?? "?"} в файлах: ${total[1] ?? "?"}`);
  console.log(`дорогие сценарии (У-642) в списке: ${expensive.length}/3`);
  if (expensive.length !== 3) ok = false;
  const specs = [...new Set(out.split(/\r?\n/).map((line) => (line.match(/› ([^›]+\.spec\.ts):/) || [])[1]).filter(Boolean))];
  console.log(`спеки: ${specs.join(", ")}`);
} catch (error) {
  console.log(`✖ playwright --list не собрался: ${String(error.stdout || error.message).slice(0, 400)}`);
  ok = false;
}

console.log("\n== Как гонять после деплоя ==");
console.log("SMOKE_BASE_URL=https://medbiohim.vercel.app SMOKE_TEST_EMAIL=… SMOKE_TEST_PASSWORD=… \\");
console.log("  npx playwright test e2e/smoke.spec.ts e2e/authorized.spec.ts e2e/reload-auth.spec.ts \\");
console.log("    e2e/critical-paths.spec.ts e2e/regression-expensive.spec.ts e2e/roles.spec.ts");
console.log("Ручной R-12 (Telegram/PdfMentor/платежи) — по разделу «Что проверять вручную» чек-листа.");

console.log(`\nИтог У-643: ${ok ? "✔ чек-лист цел, спеки собраны" : "✖ есть проблемы"}`);
process.exit(ok ? 0 : 1);
