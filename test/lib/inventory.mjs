/**
 * Инвентарь репозитория для статических контрактных тестов.
 *
 * Ничего не исполняет и не ходит в сеть: читает исходники и отдаёт
 * детерминированные списки маршрутов, эндпоинтов, монтирований воркера
 * и навигации. Один helper — чтобы У-660/662/655/658 не заводили по своему
 * парсеру и не расходились в понимании «что такое маршрут».
 *
 * Границы обхода намеренно узкие: `@/lib/api` — бочка, она импортирует все
 * api-модули сразу, поэтому в глубину по ней не идём (иначе «запросы страницы»
 * превращаются в «все запросы проекта»), а считаем именованные импорты
 * из неё на месте вызова.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "../..");

const toPosix = (p) => p.replaceAll("\\", "/");

/** Каталоги общей оболочки: они есть на каждой странице и запросов страницы не описывают. */
export const SHARED_PATH = [
  /^src\/components\/layout\//,
  /^src\/components\/ui\//,
  /^src\/components\/providers\//,
  /^src\/app\/layout\.tsx$/,
  /^src\/lib\/api\.ts$/,
];

/** Рекурсивный обход каталога; отсутствующий каталог — пустой список. */
export async function walk(dir, acc = []) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

/** Строковые литералы исходника (кавычки и бэктики), без шаблонных ${}. */
export function stringLiterals(source) {
  const out = [];
  let index = 0;
  while (index < source.length) {
    const quote = source[index];
    if (quote !== '"' && quote !== "'" && quote !== "`") {
      index += 1;
      continue;
    }
    let value = "";
    let i = index + 1;
    let closed = false;
    while (i < source.length) {
      const ch = source[i];
      if (ch === "\\") {
        value += source[i + 1] ?? "";
        i += 2;
        continue;
      }
      if (ch === quote) {
        closed = true;
        break;
      }
      if (quote === "`" && ch === "$" && source[i + 1] === "{") {
        // Шаблон с подстановкой — не статический путь; помечаем и выходим.
        value += "${}";
        let depth = 1;
        i += 2;
        while (i < source.length && depth > 0) {
          if (source[i] === "{") depth += 1;
          else if (source[i] === "}") depth -= 1;
          i += 1;
        }
        continue;
      }
      if (ch === "\n" && quote !== "`") break;
      value += ch;
      i += 1;
    }
    if (closed) out.push(value);
    index = i + 1;
  }
  return out;
}

/**
 * Маршруты приложения: каталоги `src/app/**` со `page.tsx`.
 * Группы `(group)` в URL не входят; динамические сегменты остаются `[id]`.
 */
export async function readAppRoutes() {
  const appDir = path.join(ROOT, "src", "app");
  const files = await walk(appDir);
  const routes = [];
  for (const file of files) {
    const name = path.basename(file);
    if (name !== "page.tsx" && name !== "page.ts") continue;
    const rel = toPosix(path.dirname(path.relative(appDir, file)));
    const segments = rel
      .split("/")
      .filter((part) => part && part !== ".")
      .filter((part) => !/^\(.+\)$/.test(part));
    const url = "/" + segments.join("/");
    routes.push({
      route: url === "/" ? "/" : url.replace(/\/$/, ""),
      file: toPosix(path.relative(ROOT, file)),
      isDynamic: segments.some((part) => part.startsWith("[")),
    });
  }
  return routes.sort((a, b) => a.route.localeCompare(b.route));
}

/** Пути из реестра `src/lib/endpoints.ts` (то, что реально уходит в /api/v1). */
export async function readEndpointPaths() {
  const source = await readFile(path.join(ROOT, "src", "lib", "endpoints.ts"), "utf8");
  const paths = new Set();
  for (const literal of stringLiterals(source)) {
    if (!literal.startsWith("/")) continue;
    // `/api/auth/session`, `/api/university/*` — route handlers Next, не пути прокси /api/v1.
    if (literal.startsWith("/api/") && literal !== "/api/v1") continue;
    if (literal.includes("${}")) continue;
    paths.add(literal.split("?")[0]);
  }
  return [...paths].sort();
}

/** Группы билдеров реестра: `tests: { list: () => "/tests" }` → tests → /tests. */
export async function readEndpointGroups() {
  const source = await readFile(path.join(ROOT, "src", "lib", "endpoints.ts"), "utf8");
  const groups = {};
  let current = null;
  for (const line of source.split("\n")) {
    const start = line.match(/^  ([a-zA-Z0-9_]+):\s*\{\s*$/);
    if (start) {
      current = start[1];
      groups[current] = [];
      continue;
    }
    if (current) {
      if (/^  \},\s*$/.test(line)) {
        current = null;
        continue;
      }
      for (const literal of stringLiterals(line)) {
        if (!literal.startsWith("/") || literal.includes("${}")) continue;
        if (literal.startsWith("/api/") && literal !== "/api/v1") continue;
        groups[current].push(literal.split("?")[0]);
      }
    }
  }
  for (const key of Object.keys(groups)) {
    if (!groups[key].length) delete groups[key];
  }
  return groups;
}

/**
 * Префиксы, смонтированные воркером: `v1.route("/auth", auth)` и
 * `app.route("/", health)`. health.ts объявляет `/health` вручную.
 */
export async function readWorkerMounts() {
  const index = await readFile(path.join(ROOT, "workers", "api", "src", "index.ts"), "utf8");
  const mounts = new Set();
  for (const match of index.matchAll(/\.route\(\s*"([^"]+)"/g)) {
    const prefix = match[1];
    if (prefix === "/") continue; // корень перехватывает всё: не префикс
    mounts.add(prefix.replace(/\/$/, ""));
  }
  const health = await readFile(path.join(ROOT, "workers", "api", "src", "routes", "health.ts"), "utf8");
  for (const match of health.matchAll(/health\.get\(\s*"([^"]+)"/g)) mounts.add(match[1]);
  return [...mounts].sort();
}

/** Все route-пути воркера: `.get("/x")`, `.post("/x")` и `v1.get("/x")` в index.ts. */
export async function readWorkerRoutePaths() {
  const dir = path.join(ROOT, "workers", "api", "src");
  const files = await walk(dir);
  const paths = new Set();
  for (const file of files) {
    if (!/\.ts$/.test(file)) continue;
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(/\.(?:get|post|put|patch|delete)\(\s*"([^"]+)"/g)) {
      const value = match[1].split("?")[0];
      if (value.startsWith("/")) paths.add(value);
    }
  }
  return [...paths].sort();
}

/** href из навигации/карты сайта. */
export async function readNavHrefs() {
  const candidates = [
    "src/components/layout/nav-config.ts",
    "src/lib/navigation.ts",
    "src/components/site-map/content.ts",
  ];
  const hrefs = new Set();
  for (const rel of candidates) {
    const source = await readFile(path.join(ROOT, rel), "utf8").catch(() => "");
    for (const match of source.matchAll(/href:\s*"(\/[^"]*)"/g)) hrefs.add(match[1]);
  }
  return [...hrefs].sort();
}

async function fileCacheFactory() {
  const cache = new Map();
  return async (rel) => {
    if (!cache.has(rel)) {
      cache.set(rel, await readFile(path.join(ROOT, rel), "utf8").catch(() => null));
    }
    return cache.get(rel);
  };
}

/** Разрешение импорта в файл репозитория (без node_modules и пакетов). */
function resolveCandidates(spec, fromRel) {
  let base;
  if (spec.startsWith("@/")) base = "src/" + spec.slice(2);
  else if (spec.startsWith(".")) base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));
  else return [];
  return [`${base}.tsx`, `${base}.ts`, `${base}/index.tsx`, `${base}/index.ts`];
}

function importSpecs(source) {
  const out = [];
  for (const match of source.matchAll(/(?:from\s+|import\s*\()\s*["']([^"']+)["']/g)) out.push(match[1]);
  return out;
}

/**
 * Замыкание импортов страницы без общей оболочки.
 * Глубина 3 и потолок 60 файлов: быстрее и стабильнее полного графа.
 */
export async function pageClosure(pageFile, { depth = 3, limit = 60 } = {}) {
  const read = await fileCacheFactory();
  const seen = new Set();
  const queue = [[pageFile, 0]];
  while (queue.length) {
    const [rel, level] = queue.shift();
    if (seen.has(rel) || level > depth || seen.size >= limit) continue;
    seen.add(rel);
    const source = await read(rel);
    if (source === null) continue;
    for (const spec of importSpecs(source)) {
      for (const candidate of resolveCandidates(spec, rel)) {
        if (SHARED_PATH.some((re) => re.test(candidate))) break;
        if ((await read(candidate)) === null) continue;
        queue.push([candidate, level + 1]);
        break;
      }
    }
  }
  return [...seen];
}

/** Сколько разных запросов может уйти со страницы: группы endpoints + импорты из @/lib/api. */
export async function pageRequestSurface(pageFile) {
  const read = await fileCacheFactory();
  const files = await pageClosure(pageFile);
  const groups = new Set();
  const apiFns = new Set();
  for (const rel of files) {
    const source = await read(rel);
    if (!source) continue;
    for (const match of source.matchAll(/endpoints\.([a-zA-Z0-9_]+)\./g)) groups.add(match[1]);
    for (const match of source.matchAll(/import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+["']@\/lib\/api["']/g)) {
      for (const part of match[1].split(",")) {
        const name = part.trim().split(/\s+as\s+/)[0].trim();
        if (name && name !== "type") apiFns.add(name);
      }
    }
  }
  return {
    files,
    groups: [...groups].sort(),
    apiFns: [...apiFns].sort(),
    requests: groups.size + apiFns.size,
  };
}

const GATE_MARKERS = [
  /Войдите/,
  /\bhasToken\b/,
  /\buseAuth\b/,
  /\brequireAuth\b/,
  /\bAdminGate\b/,
  /\bTeacherGate\b/,
  /redirect\(\s*["'`]\/login/,
  /router\.replace\(\s*["'`]\/login/,
  /\/login\?next=/,
];

/** Есть ли на странице (или в её близких компонентах) гейт гостя. */
export async function pageAuthEvidence(pageFile, depth = 2) {
  const read = await fileCacheFactory();
  const seen = new Set();
  const queue = [[pageFile, 0]];
  while (queue.length) {
    const [rel, level] = queue.shift();
    if (seen.has(rel) || level > depth) continue;
    seen.add(rel);
    const source = await read(rel);
    if (!source) continue;
    if (GATE_MARKERS.some((re) => re.test(source))) return { found: true, file: rel };
    for (const spec of importSpecs(source)) {
      for (const candidate of resolveCandidates(spec, rel)) {
        if (SHARED_PATH.some((re) => re.test(candidate))) break;
        if ((await read(candidate)) === null) continue;
        queue.push([candidate, level + 1]);
        break;
      }
    }
  }
  return { found: false, file: null };
}

/** Контракты страниц: явный список с бюджетом запросов и уровнем доступа. */
export async function readPageContracts() {
  const file = path.join(ROOT, "test", "fixtures", "page-contracts.json");
  const raw = await readFile(file, "utf8").catch(() => null);
  if (raw === null) return { version: 0, routes: {} };
  return JSON.parse(raw);
}

/** Контроллеры `use*.ts(x)` — то, что У-714 держит в бюджете 300 строк. */
export async function readControllers() {
  const files = await walk(path.join(ROOT, "src"));
  const controllers = [];
  for (const file of files) {
    const base = path.basename(file);
    if (!/^use[A-Z0-9_.-].*\.(ts|tsx)$/.test(base)) continue;
    if (base.includes(".test.")) continue;
    const rel = toPosix(path.relative(ROOT, file));
    if (rel.includes("/__tests__/") || rel.endsWith(".d.ts")) continue;
    const source = await readFile(file, "utf8");
    controllers.push({ file: rel, loc: source.split("\n").length });
  }
  return controllers.sort((a, b) => b.loc - a.loc);
}
