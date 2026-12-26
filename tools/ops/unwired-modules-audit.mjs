#!/usr/bin/env node
/**
 * Аудит «модули в main, но не подключены» (read-only, без сети и БД).
 *
 * Вопрос, который он отвечает: какие экспортируемые компоненты лежат в
 * src/components, но недостижимы ни с одной страницы/лейаута src/app по цепочке
 * импортов (статических и динамических `import(...)` / next/dynamic).
 *
 * Зачем: в кампании «99 задач» несколько модулей (MnemonicQueue, OcclusionEditor,
 * PreClassPackCard) были написаны и покрыты тестами, но в интерфейс не попали —
 * их «подключение» проверяется тестом test/unwired-modules-audit.test.mjs.
 *
 * Запуск:
 *   node tools/ops/unwired-modules-audit.mjs
 *   node tools/ops/unwired-modules-audit.mjs --json
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "..", "..");

const CODE_EXT = [".tsx", ".ts", ".jsx", ".js", ".mjs"];
const COMPONENT_NAME = /^[A-Z][A-Za-z0-9]*$/;

function toPosix(p) {
  return p.split(path.sep).join("/");
}

async function walk(dir, out = []) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === ".next" || entry.name === ".git") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, out);
    else if (CODE_EXT.some((ext) => entry.name.endsWith(ext))) out.push(full);
  }
  return out;
}

/** Спецификаторы импортов файла: `from "x"`, `import("x")`, `require("x")`. */
export function importSpecifiers(source) {
  const specs = [];
  const patterns = [
    /(?:from|import)\s*["']([^"']+)["']/g,
    /import\s*\(\s*["']([^"']+)["']\s*\)/g,
    /require\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const re of patterns) {
    for (const match of source.matchAll(re)) specs.push(match[1]);
  }
  return [...new Set(specs)];
}

async function exists(file) {
  try {
    await readFile(file);
    return true;
  } catch {
    return false;
  }
}

async function resolveSpecifier(spec, fromFile, root = REPO_ROOT) {
  let base;
  if (spec.startsWith("@/")) base = path.join(root, "src", spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
  else return null;
  const candidates = [
    base,
    ...CODE_EXT.map((ext) => base + ext),
    ...CODE_EXT.map((ext) => path.join(base, "index" + ext)),
  ];
  for (const candidate of candidates) {
    if (await exists(candidate)) return candidate;
  }
  return null;
}

/** Экспортируемые компоненты файла (PascalCase): `export function X`, `export const X =`. */
export function exportedComponents(source) {
  const names = new Set();
  for (const match of source.matchAll(/export\s+(?:async\s+)?function\s+([A-Z][A-Za-z0-9]*)\s*\(/g)) {
    names.add(match[1]);
  }
  for (const match of source.matchAll(/export\s+const\s+([A-Z][A-Za-z0-9]*)\s*[:=]/g)) {
    names.add(match[1]);
  }
  for (const match of source.matchAll(/export\s*\{([^}]+)\}/g)) {
    for (const part of match[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop()?.trim() || "";
      if (COMPONENT_NAME.test(name)) names.add(name);
    }
  }
  return [...names].sort();
}

/**
 * Компоненты, недостижимые из точек входа (src/app/**: страницы, лейауты,
 * route-обработчики). Возвращает [{ file, relative, components }] по алфавиту.
 */
export async function auditUnwiredModules(root = REPO_ROOT) {
  const srcDir = path.join(root, "src");
  const appDir = path.join(srcDir, "app");
  const componentsDir = path.join(srcDir, "components");
  const entries = (await walk(appDir)).filter((f) => !/\.test\.[cm]?[jt]sx?$/.test(f));

  const sources = new Map();
  const readSource = async (file) => {
    if (!sources.has(file)) sources.set(file, await readFile(file, "utf8").catch(() => ""));
    return sources.get(file);
  };

  const reachable = new Set();
  const queue = [...entries];
  while (queue.length) {
    const file = queue.shift();
    if (reachable.has(file)) continue;
    reachable.add(file);
    const source = await readSource(file);
    for (const spec of importSpecifiers(source)) {
      const resolved = await resolveSpecifier(spec, file, root);
      if (resolved && !reachable.has(resolved)) queue.push(resolved);
    }
  }

  const componentFiles = (await walk(componentsDir)).filter(
    (f) => !/__tests__/.test(f) && !/\.test\.[cm]?[jt]sx?$/.test(f) && /\.(tsx|jsx)$/.test(f),
  );
  const unwired = [];
  for (const file of componentFiles) {
    if (reachable.has(file)) continue;
    const names = exportedComponents(await readSource(file));
    if (!names.length) continue;
    unwired.push({ file, relative: toPosix(path.relative(root, file)), components: names });
  }
  return unwired.sort((a, b) => a.relative.localeCompare(b.relative));
}

async function main() {
  const json = process.argv.includes("--json");
  const unwired = await auditUnwiredModules();
  if (json) {
    console.log(JSON.stringify(unwired, null, 2));
    return;
  }
  console.log(`Неподключённых компонентов: ${unwired.length}`);
  for (const item of unwired) {
    console.log(`  ${item.relative} — ${item.components.join(", ")}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
