// pack-114 / MIGRATE-15: гейт «0 запросов /content/**».
//
// Статический подсчёт обращений к статике `/content/**` по scope
// (по умолчанию `src`, `workers/api/src`, `next.config.ts`).
// Поиск строк-паттернов (бриф): `"/content/`, `'/content/`, `/content/"`.
// Сканирование read-only: вывод — только список `file:line`.
// `--dry` — совместимость с CI (вывод и exit-код те же, что без него).
//
// Exit 0 — все находки в ALLOWLIST (или находок нет).
// Exit 1 — есть хотя бы одна находка вне ALLOWLIST.
// `--self-test` — встроенная проверка на временной фикстуре (без зависимостей).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_SCOPES = ["src", path.join("workers", "api", "src"), "next.config.ts"];
const CODE_EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
const QUOTE_CHARS = new Set(["'", '"', "`"]);
const MARKER = "/content/";

// ---------------------------------------------------------------------------
// ALLOWLIST (pack-180).
//
// Каждая запись — путь (точный или glob) + обоснование. Запись с `lineIncludes`
// покрывает только строки, содержащие указанный фрагмент (комментарии-хиты);
// запись без `lineIncludes` покрывает файл/каталог целиком (контрактные тесты,
// HTTP-маршруты Hono). Реальный запрос `src/lib/portalContent.ts:354` в
// allowlist НЕ входит — его закрывает pack-179; пока он жив, гейт выходит 1.
// ---------------------------------------------------------------------------
const ALLOWLIST = [
  // Контрактные тесты: утверждения о формате/трансформации путей `/content/…`
  // (фикстуры и ожидания), а не сетевые запросы к статике.
  {
    path: "src/lib/__tests__/media-url.test.ts",
    reason: "контрактные тесты media-url (фикстуры/ожидания формата путей)",
  },
  {
    path: "src/lib/__tests__/explanation-media.test.ts",
    reason: "контрактные тесты explanation-media (фикстуры/ожидания)",
  },
  {
    path: "src/lib/__tests__/portal-mc-content.test.ts",
    reason: "контрактные тесты portal-mc-content (фикстуры/ожидания)",
  },
  // Комментарии-хиты: `/content/…` встречается только в тексте комментария/JSDoc.
  {
    path: "src/lib/explanation-media.ts",
    lineIncludes: "/content/chem/q-17.webp",
    reason: "JSDoc-пример относительного адреса, не литерал запроса",
  },
  {
    path: "src/lib/media-url.ts",
    lineIncludes: "/content/...",
    reason: "комментарий о прежнем формате путей, не литерал запроса",
  },
  // Маршруты Hono в workers/api: `/content/...` — путь HTTP-эндпоинта API
  // (например, admin.post("/content/import")), а не обращение к статике фронта.
  {
    path: "workers/api/src/routes/**",
    reason: "URL HTTP-маршрутов Hono (workers/api), не статика фронта",
  },
];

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

function globToRegExp(glob) {
  const esc = glob.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  const body = esc.replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0000/g, ".*");
  return new RegExp("^" + body + "$");
}

const ALLOW_RULES = ALLOWLIST.map((entry) => ({
  ...entry,
  re: entry.path.includes("*") ? globToRegExp(entry.path) : null,
}));

function matchAllowlist(relPath, line) {
  for (const rule of ALLOW_RULES) {
    const pathOk = rule.re ? rule.re.test(relPath) : relPath === rule.path;
    if (!pathOk) continue;
    if (rule.lineIncludes && !line.includes(rule.lineIncludes)) continue;
    return rule;
  }
  return null;
}

function parseArgs(argv) {
  const scopes = [];
  const flags = { dry: false, selfTest: false, verbose: false };
  for (const a of argv) {
    if (a === "--dry") flags.dry = true;
    else if (a === "--self-test") flags.selfTest = true;
    else if (a === "--verbose") flags.verbose = true;
    else scopes.push(a);
  }
  return { scopes: scopes.length > 0 ? scopes : DEFAULT_SCOPES, flags };
}

function collectFiles(scope, root = REPO) {
  const full = path.resolve(root, scope);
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

const relTo = (root, p) => path.relative(root, p).replace(/\\/g, "/");

function scan(scopes, root = REPO) {
  const seen = new Set();
  const hits = [];
  for (const scope of scopes) {
    for (const file of collectFiles(scope, root)) {
      let text;
      try {
        text = fs.readFileSync(file, "utf8");
      } catch {
        continue;
      }
      const relPath = relTo(root, file);
      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!isHit(line)) continue;
        const key = relPath + ":" + (i + 1);
        if (seen.has(key)) continue;
        seen.add(key);
        const rule = matchAllowlist(relPath, line);
        hits.push({ key, allowed: Boolean(rule), reason: rule ? rule.reason : null });
      }
    }
  }
  return hits;
}

function runSelfTest() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "content-static-gate-"));
  const write = (rel, body) => {
    const full = path.join(tmp, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body, "utf8");
  };
  try {
    // Разрешённые: контрактный тест, маршрут Hono, комментарий-хит.
    write("src/lib/__tests__/media-url.test.ts", 'expect(build("a")).toBe("/content/a.webp");\n');
    write("workers/api/src/routes/admin/content.ts", 'admin.post("/content/import", h);\n');
    write("src/lib/media-url.ts", ' * прежние пути `/content/...`,\n');
    const ok = scan(["src", "workers/api/src"], tmp);
    const okBlocking = ok.filter((h) => !h.allowed);
    if (ok.length !== 3 || okBlocking.length !== 0) {
      throw new Error(`self-test: ожидалось 3 разрешённых хита, получено ${JSON.stringify(ok)}`);
    }

    // Запрещённые: реальный запрос, литерал /content/ в разрешённом по имени файле
    // с другой строкой и в файле, которого нет в allowlist.
    write("src/lib/portalContent.ts", 'return getJson(`/content/portals/mc-${id}.json`);\n');
    write("src/lib/media-url.ts", ' * прежние пути `/content/...`,\nconst u = "/content/real.json";\n');
    write("src/lib/__tests__/other.test.ts", 'const u = "/content/x.json";\n');
    write("workers/api/src/lib/util.ts", 'const u = "/content/x.json";\n');
    const bad = scan(["src", "workers/api/src"], tmp);
    const badBlocking = bad.filter((h) => !h.allowed);
    const expectedBlocking = [
      "src/lib/__tests__/other.test.ts:1",
      "src/lib/media-url.ts:2",
      "src/lib/portalContent.ts:1",
      "workers/api/src/lib/util.ts:1",
    ];
    const actualBlocking = badBlocking.map((h) => h.key).sort();
    if (JSON.stringify(actualBlocking) !== JSON.stringify(expectedBlocking)) {
      throw new Error(
        `self-test: блокирующие хиты не совпали: ${JSON.stringify(actualBlocking)} != ${JSON.stringify(expectedBlocking)}`,
      );
    }
    console.log("self-test OK: allowlist пропускает только разрешённые пути/строки, новые находки блокируются");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const { scopes, flags } = parseArgs(process.argv.slice(2));

if (flags.selfTest) {
  try {
    runSelfTest();
    process.exit(0);
  } catch (err) {
    console.error(String(err && err.message ? err.message : err));
    process.exit(1);
  }
}

const hits = scan(scopes, REPO);
for (const h of hits) {
  if (h.allowed) console.log(`allowed: ${h.key} — ${h.reason}`);
  else console.log(h.key);
}
const allowedCount = hits.filter((h) => h.allowed).length;
const blockingCount = hits.length - allowedCount;
if (flags.verbose || blockingCount > 0) {
  console.error(`# content-static-gate: всего ${hits.length}, в allowlist ${allowedCount}, вне allowlist ${blockingCount}`);
}
if (blockingCount > 0) process.exit(1);
