/**
 * У-660. Manifest ↔ reality.
 *
 * «Манифест» здесь — два явных списка, которые до сих пор жили только в голове:
 *  - test/fixtures/page-contracts.json (страница → доступ → бюджет запросов);
 *  - src/lib/endpoints.ts (единственный реестр путей /api/v1).
 *
 * Тест ловит три класса расхождений без человека:
 *  1) ссылка навигации/карты сайта ведёт в никуда (нет page.tsx и нет редиректа);
 *  2) контракт страницы ссылается на удалённый/переименованный файл, а новая
 *     страница осталась без контракта;
 *  3) apiPrefix из реестра не смонтирован воркером;
 *  4) /api/v1/health перестал отдавать ожидаемую структуру.
 *
 * Живая проверка health включается только при SMOKE_BASE_URL: обычный
 * `npm test` не ходит в сеть.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  ROOT,
  readAppRoutes,
  readEndpointPaths,
  readNavHrefs,
  readPageContracts,
  readWorkerMounts,
  readWorkerRoutePaths,
} from "./lib/inventory.mjs";

const BASE_URL = process.env.SMOKE_BASE_URL || "";

test("каждый пункт навигации и карты сайта ведёт на страницу или редирект", async () => {
  const routes = new Set((await readAppRoutes()).map((item) => item.route));
  const config = await readFile(path.join(ROOT, "next.config.ts"), "utf8");
  const redirects = new Set([...config.matchAll(/source:\s*"([^"]+)"/g)].map((match) => match[1]));
  const broken = (await readNavHrefs()).filter((href) => !routes.has(href) && !redirects.has(href));
  assert.deepEqual(
    broken,
    [],
    `ссылки в навигации без страницы и без редиректа: ${broken.join(", ")}`,
  );
});

test("manifest ↔ reality: у каждого маршрута есть контракт, у каждого контракта — page.tsx", async () => {
  const routes = await readAppRoutes();
  const { routes: contracts } = await readPageContracts();
  const routeSet = new Set(routes.map((item) => item.route));
  const contractKeys = Object.keys(contracts);

  const missing = routes.filter((item) => !contracts[item.route]).map((item) => item.route);
  assert.deepEqual(
    missing,
    [],
    `новые страницы без контракта: ${missing.join(", ")} — добавьте запись в test/fixtures/page-contracts.json ` +
      "или выполните `node scripts/architecture-metrics.mjs --write-contracts`",
  );

  const stale = contractKeys.filter((key) => !routeSet.has(key));
  assert.deepEqual(stale, [], `контракты удалённых страниц: ${stale.join(", ")}`);

  for (const [route, contract] of Object.entries(contracts)) {
    const page = path.join(ROOT, contract.page);
    const exists = await readFile(page, "utf8").then(
      () => true,
      () => false,
    );
    assert.ok(exists, `${route}: контракт ссылается на отсутствующий файл ${contract.page}`);
  }
});

test("каждый apiPrefix реестра путей существует в воркере", async () => {
  const paths = await readEndpointPaths();
  const mounts = new Set(await readWorkerMounts());
  const workerPaths = await readWorkerRoutePaths();
  const missing = [];
  for (const endpoint of paths) {
    const prefix = "/" + endpoint.split("/")[1];
    if (mounts.has(prefix)) continue;
    // Часть путей живёт «алиасом» внутри другого роутера (`plans` отдаёт
    // и /subject-plans, `block8` — /sos). Тогда префикс объявлен literal-путём.
    const declared = workerPaths.some(
      (route) => route === prefix || route.startsWith(prefix + "/") || route === endpoint,
    );
    if (!declared) missing.push(endpoint);
  }
  assert.deepEqual(missing, [], `пути без маршрута в workers/api: ${missing.join(", ")}`);
});

test("health объявляет /health и /api/v1/health с ожидаемой структурой", async () => {
  const source = await readFile(path.join(ROOT, "workers", "api", "src", "routes", "health.ts"), "utf8");
  assert.match(source, /health\.get\("\/health"/, "нет GET /health");
  assert.match(source, /health\.get\("\/api\/v1\/health"/, "нет GET /api/v1/health");
  for (const key of ["status", "service", "revision", "time", "supabaseConfigured", "redisConfigured"]) {
    assert.match(source, new RegExp(`\\b${key}\\b`), `в payload health нет поля ${key}`);
  }
  const proxy = await readFile(path.join(ROOT, "src", "app", "api", "v1", "[...path]", "route.ts"), "utf8");
  assert.match(proxy, /api\/v1/, "прокси не собирает путь /api/v1");
});

test(
  "живой /api/v1/health отвечает структурой",
  { skip: BASE_URL ? false : "SMOKE_BASE_URL не задан — живой health не проверяется" },
  async () => {
    const response = await fetch(`${BASE_URL.replace(/\/$/, "")}/api/v1/health`);
    assert.equal(response.status, 200);
    const payload = await response.json();
    const data = payload.data ?? payload;
    assert.equal(data.status, "ok");
    assert.equal(data.service, "medbiohim-api");
    assert.equal(typeof data.revision, "string");
  },
);
