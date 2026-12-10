/**
 * У-661. Статическая часть тестовой пирамиды: проверки существуют и подключены.
 *
 * Отдельные гейты (границы модулей, nav, LOC, токены) уже живут в своих
 * файлах; этот тест сторожит другое — что гейт не «забыт» вне `npm test`,
 * что e2e-каталог действительно сканируется Playwright, а vitest берёт
 * DOM-слой. Написанный, но не запускаемый тест — это ноль.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import { ROOT } from "./lib/inventory.mjs";

const STATIC_GATES = [
  "test/module-boundaries.test.mjs", // границы модулей
  "test/nav-integrity.test.mjs", // nav-инвариант
  "test/architecture-fitness.test.mjs", // LOC страниц/модулей/компонентов
  "test/controller-budget.test.mjs", // LOC контроллеров (У-714)
  "test/theme-tokens.test.mjs", // токены темы
  "test/manifest-reality.test.mjs", // маршруты ↔ manifest (У-660)
  "test/page-contracts.test.mjs", // page-contract (У-655)
  "test/endpoints-worker-contract.test.mjs", // endpoints ↔ worker (У-662)
  "test/page-request-budget.test.mjs", // бюджеты запросов + auth (У-658)
  "test/response-guards-contract.test.mjs", // guards на границе (У-654)
  "test/models-unit.test.mjs", // unit-модели (У-663)
  "test/session-clock-race.test.mjs", // гонка таймера (У-647)
];

test("все статические гейты пирамиды на месте", async () => {
  const missing = [];
  for (const file of STATIC_GATES) {
    const text = await readFile(path.join(ROOT, file), "utf8").catch(() => null);
    if (text === null) missing.push(file);
    else assert.match(text, /node:test/, `${file}: это не node:test-гейт`);
  }
  assert.deepEqual(missing, [], `гейты пропали: ${missing.join(", ")}`);
});

test("npm test действительно запускает все test/**/*.test.mjs", async () => {
  const pkg = JSON.parse(await readFile(path.join(ROOT, "package.json"), "utf8"));
  assert.match(pkg.scripts.test, /test\/\*\*\/\*\.test\.mjs/);

  const files = (await readdir(path.join(ROOT, "test"), { recursive: true }))
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => file.endsWith(".test.mjs"));
  assert.ok(files.length > 40, `тестов найдено ${files.length}`);
  // Плоский glob `test/**/*.test.mjs` покрывает и вложенные каталоги.
  const nested = files.filter((file) => file.includes("/"));
  for (const file of nested) {
    assert.match(file, /^[^/]+\/.+\.test\.mjs$/, `вложенный тест не попадёт в glob: ${file}`);
  }
});

test("Playwright сканирует e2e и не требует прод по умолчанию", async () => {
  const config = await readFile(path.join(ROOT, "playwright.config.ts"), "utf8");
  assert.match(config, /testDir:\s*"\.\/e2e"/);
  const specs = (await readdir(path.join(ROOT, "e2e"))).filter((file) => file.endsWith(".spec.ts"));
  for (const required of [
    "smoke.spec.ts",
    "authorized.spec.ts",
    "roles.spec.ts",
    "critical-paths.spec.ts",
    "regression-expensive.spec.ts",
    "visual.spec.ts",
    "reload-auth.spec.ts",
  ]) {
    assert.ok(specs.includes(required), `нет e2e/${required}`);
  }
  // Скелеты обязаны пропускаться без стенда, а не падать.
  for (const file of ["critical-paths.spec.ts", "visual.spec.ts", "reload-auth.spec.ts"]) {
    const text = await readFile(path.join(ROOT, "e2e", file), "utf8");
    assert.match(text, /test\.skip|ENABLED/, `${file}: нет skip без стенда`);
  }
});

test("vitest берёт DOM-слой (hooks/components/modules)", async () => {
  const config = await readFile(path.join(ROOT, "vitest.config.mts"), "utf8");
  assert.match(config, /src\/components\/\*\*\/__tests__/);
  assert.match(config, /src\/hooks\/__tests__/);
  assert.match(config, /src\/modules\/\*\*\/__tests__/);
});
