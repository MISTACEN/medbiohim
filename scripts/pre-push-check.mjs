/**
 * Локальный «шлюз» перед пушем: воспроизводит проверки, которые делает CI и Vercel.
 *
 * Зачем: Vercel собирает проект БЕЗ `workers/api/node_modules`, и если корневой
 * `tsconfig` втянет воркерный файл, сборка падает на `Cannot find module
 * '@upstash/redis/cloudflare'` — локально этого не видно, потому что зависимости
 * воркера установлены. Поэтому шаг 1 временно прячет `workers/api/node_modules`.
 *
 * Шаги:
 *   1. typecheck без воркерных зависимостей (как на Vercel);
 *   2. сборка Next;
 *   3. корневые тесты (архитектура, дизайн-токены, юниты);
 *   4. проверки воркера (tsc + node --test).
 *
 *   node scripts/pre-push-check.mjs            # все шаги
 *   node scripts/pre-push-check.mjs --fast     # без сборки и тестов
 */
import { existsSync, renameSync } from "node:fs";
import { spawnSync } from "node:child_process";

const fast = process.argv.includes("--fast");
const workerModules = "workers/api/node_modules";
const hidden = "workers/api/node_modules.__hidden";

function run(label, command, args, cwd = ".") {
  process.stdout.write(`\n▶ ${label}\n`);
  const result = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    console.error(`\n✖ ${label} — упало. Пуш отменён.`);
    process.exit(result.status ?? 1);
  }
}

// 1. Typecheck в условиях Vercel: без воркерных зависимостей.
let moved = false;
if (existsSync(workerModules)) {
  try {
    renameSync(workerModules, hidden);
    moved = true;
  } catch {
    console.warn("! не удалось спрятать workers/api/node_modules — шаг будет менее строгим");
  }
}
try {
  run("typecheck без воркерных зависимостей (Vercel-режим)", "npx", ["tsc", "--noEmit"]);
} finally {
  if (moved) {
    try {
      renameSync(hidden, workerModules);
    } catch {
      console.error("! верните каталог вручную: workers/api/node_modules.__hidden → workers/api/node_modules");
      process.exit(1);
    }
  }
}

if (!fast) {
  run("сборка Next", "npm", ["run", "build"]);
  run("корневые тесты", "npm", ["test"]);
}
run("проверки воркера", "npm", ["run", "check"], "workers/api");

console.log("\n✔ все проверки прошли — можно пушить");
