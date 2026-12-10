#!/usr/bin/env node
/**
 * Метрики архитектуры MEDBIOHIM (У-653): страницы, компоненты, маршруты API,
 * контроллеры, LOC. Только читает дерево, ничего не деплоит и не пишет,
 * если не попросили явно.
 *
 *   node scripts/architecture-metrics.mjs                 # markdown в stdout
 *   node scripts/architecture-metrics.mjs --out FILE      # markdown в файл
 *   node scripts/architecture-metrics.mjs --json          # JSON в stdout
 *   node scripts/architecture-metrics.mjs --write-contracts
 *   node scripts/architecture-metrics.mjs --write-controller-baseline
 *
 * `--write-contracts` дополняет test/fixtures/page-contracts.json новыми
 * маршрутами, не меняя уже записанные контракты: бюджет запросов — «крыса»,
 * его поднимают осознанно, а не прогоном скрипта.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  ROOT,
  pageAuthEvidence,
  readAppRoutes,
  readControllers,
  readEndpointGroups,
  readEndpointPaths,
  readPageContracts,
  readWorkerMounts,
  readWorkerRoutePaths,
  walk,
} from "../test/lib/inventory.mjs";

export const CONTROLLER_BUDGET = 300;
export const REQUEST_BUDGET = 8;
export const CONTRACTS_FILE = "test/fixtures/page-contracts.json";
export const CONTROLLER_BASELINE_FILE = "test/fixtures/controller-budgets.json";

const toPosix = (p) => p.replaceAll("\\", "/");
const loc = (text) => text.split("\n").length;

/** Уровень доступа страницы: явные разделы сильнее эвристики по гейту. */
export async function inferAuth(route, pageFile) {
  if (route === "/admin" || route.startsWith("/admin/")) return "admin";
  if (route === "/teacher" || route.startsWith("/teacher/")) return "teacher";
  const evidence = await pageAuthEvidence(pageFile);
  return evidence.found ? "user" : "public";
}

async function collect() {
  const routes = await readAppRoutes();
  const controllers = await readControllers();
  const endpoints = await readEndpointPaths();
  const groups = await readEndpointGroups();
  const mounts = await readWorkerMounts();
  const workerPaths = await readWorkerRoutePaths();
  const srcFiles = await walk(path.join(ROOT, "src"));
  const componentFiles = srcFiles.filter(
    (file) => toPosix(file).includes("/src/components/") && /\.(tsx|ts)$/.test(file) && !/\.(test|spec)\./.test(file),
  );
  const appFiles = srcFiles.filter((file) => toPosix(file).includes("/src/app/") && /\.(tsx|ts)$/.test(file));

  let appLoc = 0;
  let componentLoc = 0;
  let libLoc = 0;
  for (const file of srcFiles) {
    if (!/\.(ts|tsx)$/.test(file)) continue;
    const rel = toPosix(path.relative(ROOT, file));
    const source = await readFile(file, "utf8");
    if (rel.startsWith("src/app/")) appLoc += loc(source);
    else if (rel.startsWith("src/components/")) componentLoc += loc(source);
    else if (rel.startsWith("src/lib/")) libLoc += loc(source);
  }

  return {
    pages: routes.length,
    dynamicPages: routes.filter((route) => route.isDynamic).length,
    pageFiles: appFiles.length,
    components: componentFiles.length,
    appLoc,
    componentLoc,
    libLoc,
    controllers: controllers.length,
    controllerLoc: controllers.reduce((sum, item) => sum + item.loc, 0),
    overBudgetControllers: controllers.filter((item) => item.loc > CONTROLLER_BUDGET),
    endpointPaths: endpoints.length,
    endpointGroups: Object.keys(groups),
    workerMounts: mounts.length,
    workerRoutePaths: workerPaths.length,
    routes,
    controllersList: controllers,
  };
}

function markdown(metrics) {
  const rows = [
    ["Страницы (page.tsx)", metrics.pages],
    ["  из них динамические", metrics.dynamicPages],
    ["Файлы src/app (ts/tsx)", metrics.pageFiles],
    ["Компоненты (src/components)", metrics.components],
    ["Контроллеры use*.ts(x)", metrics.controllers],
    ["  превышают бюджет 300 строк", metrics.overBudgetControllers.length],
    ["Пути API в endpoints.ts", metrics.endpointPaths],
    ["Группы билдеров endpoints", metrics.endpointGroups.length],
    ["Монтирования воркера", metrics.workerMounts],
    ["Route-пути воркера", metrics.workerRoutePaths],
    ["LOC src/app", metrics.appLoc],
    ["LOC src/components", metrics.componentLoc],
    ["LOC src/lib", metrics.libLoc],
  ];
  const table = rows.map(([name, value]) => `| ${name} | ${value} |`).join("\n");
  const over = metrics.overBudgetControllers
    .map((item) => `| \`${item.file}\` | ${item.loc} |`)
    .join("\n");
  return [
    "# Метрики архитектуры MEDBIOHIM",
    "",
    "Сгенерировано `node scripts/architecture-metrics.mjs` — не править руками.",
    "",
    "| Метрика | Значение |",
    "| --- | ---: |",
    table,
    "",
    `## Контроллеры сверх бюджета (${CONTROLLER_BUDGET} строк)`,
    "",
    "| Файл | Строк |",
    "| --- | ---: |",
    over || "| — | — |",
    "",
  ].join("\n");
}

async function writeContracts() {
  const existing = await readPageContracts();
  const routes = await readAppRoutes();
  const next = { version: existing.version || 1, routes: { ...existing.routes } };
  let added = 0;
  for (const item of routes) {
    if (next.routes[item.route]) continue;
    const { pageRequestSurface } = await import("../test/lib/inventory.mjs");
    const surface = await pageRequestSurface(item.file);
    next.routes[item.route] = {
      page: item.file,
      auth: await inferAuth(item.route, item.file),
      maxRequests: Math.max(surface.requests, REQUEST_BUDGET),
      status: "baseline",
      note: "baseline: зафиксировано при внедрении контрактов (У-655/У-658)",
    };
    added += 1;
  }
  const sorted = {};
  for (const key of Object.keys(next.routes).sort()) sorted[key] = next.routes[key];
  next.routes = sorted;
  await writeFile(path.join(ROOT, CONTRACTS_FILE), JSON.stringify(next, null, 2) + "\n", "utf8");
  return added;
}

async function writeControllerBaseline() {
  const controllers = await readControllers();
  const budgets = {};
  for (const item of controllers) {
    if (item.loc > CONTROLLER_BUDGET) budgets[item.file] = item.loc;
  }
  const payload = {
    version: 1,
    budget: CONTROLLER_BUDGET,
    note: "Существующие превышения зафиксированы по факту; расти им нельзя, новые контроллеры обязаны уложиться в budget.",
    budgets,
  };
  await writeFile(path.join(ROOT, CONTROLLER_BASELINE_FILE), JSON.stringify(payload, null, 2) + "\n", "utf8");
  return Object.keys(budgets).length;
}

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : null;
};

const metrics = await collect();

if (flag("--write-contracts")) {
  const added = await writeContracts();
  console.log(`page-contracts.json: добавлено ${added} маршрутов`);
}
if (flag("--write-controller-baseline")) {
  const count = await writeControllerBaseline();
  console.log(`controller-budgets.json: ${count} существующих превышений`);
}
if (flag("--json")) {
  console.log(JSON.stringify({ ...metrics, routes: undefined, controllersList: undefined }, null, 2));
} else if (!flag("--write-contracts") && !flag("--write-controller-baseline")) {
  const text = markdown(metrics);
  const out = option("--out");
  if (out) {
    await writeFile(path.resolve(ROOT, out), text, "utf8");
    console.log(`записано: ${out}`);
  } else {
    process.stdout.write(text);
  }
}
