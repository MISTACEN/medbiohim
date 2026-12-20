// pack-114 / MIGRATE-15: гейт «0 запросов /content/**».
//
// Статический подсчёт обращений к статике `/content/**` по scope
// (по умолчанию `src`, `workers/api/src`, `next.config.ts`).
// Поиск строк-паттернов (бриф): `"/content/`, `'/content/`, `/content/"`.
// Сканирование read-only: вывод — только список `file:line`.
// `--dry` принят для совместимости с CI (без него поведение то же).
// Exit 1, если найден хотя бы один такой проход (гейт не пройден); иначе 0.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_SCOPES = ["src", path.join("workers", "api", "src"), "next.config.ts"];
const CODE_EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
const QUOTE_CHARS = new Set(["'", '"', "`"]);
const MARKER = "/content/";

/** Строка — проход, если встречается литерал URL /content/…:
 *  - кавычка (`"`, `'` или `` ` ``) непосредственно перед `/content/`;
 *  - `/content/` непосредственно перед закрывающей кавычкой. */
function isHit(line) {
  let idx = line.indexOf(MARKER);
  while (idx !== -1) {
    if (idx > 0 && QUOTE_CHARS.has(line[idx - 1])) return true;
    const after = idx + MARKER.length;
    if (line[after] === '"' || line[after] === "'" || line[after] === "`") return true;
    idx = line.indexOf(MARKER, idx + 1);
  }
  return false;
}

function parseArgs(argv) {
  const scopes = [];
  for (const a of argv) {
    if (a === "--dry") continue;
    scopes.push(a);
  }
  return { scopes: scopes.length > 0 ? scopes : DEFAULT_SCOPES };
}

function collectFiles(scope) {
  const full = path.resolve(REPO, scope);
  let stat;
  try {
    stat = fs.statSync(full);
  } catch {
    return [];
  }
  if (stat.isFile()) {
    return CODE_EXT.has(path.extname(full)) ? [full] : [];
  }
  const out = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === "node_modules") continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(fullPath);
      else if (CODE_EXT.has(path.extname(entry.name))) out.push(fullPath);
    }
  };
  walk(full);
  return out;
}

const rel = (p) => path.relative(REPO, p).replace(/\\/g, "/");

const { scopes } = parseArgs(process.argv.slice(2));
const seen = new Set();
const hits = [];
for (const scope of scopes) {
  for (const file of collectFiles(scope)) {
    let text;
    try {
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (isHit(lines[i])) {
        const key = rel(file) + ":" + (i + 1);
        if (!seen.has(key)) {
          seen.add(key);
          hits.push(key);
        }
      }
    }
  }
}
for (const h of hits) console.log(h);
if (hits.length > 0) process.exit(1);
