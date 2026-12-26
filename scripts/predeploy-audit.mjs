import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, relative, extname } from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
let failures = 0;
let warnings = 0;

const pass = (m) => console.log("[PASS] " + m);
const warn = (m) => { warnings++; console.log("[WARN] " + m); };
const fail = (m) => { failures++; console.error("[FAIL] " + m); };

function run(command, args, label, extraEnv = {}) {
  const r = spawnSync(command, args, {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, ...extraEnv },
    shell: process.platform === "win32"
  });
  if (r.status === 0) pass(label);
  else fail(label + " (exit " + (r.status ?? "unknown") + ")");
  return r.status === 0;
}

async function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (["node_modules", ".next", ".git", "dist", "out"].includes(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path, out);
    else out.push(path);
  }
  return out;
}

console.log("MEDBIOHIM PRE-DEPLOY AUDIT");
console.log("==========================");

for (const required of [
  "package.json",
  "tsconfig.json",
  "next.config.ts",
  "src/app/api/v1/[...path]/route.ts",
  ".env.example"
]) {
  if (existsSync(join(root, required))) pass("required: " + required);
  else fail("missing required path: " + required);
}

if (!existsSync(join(root, "package-lock.json"))) {
  warn("package-lock.json is not tracked/present; npm/Vercel resolve dependency ranges instead of a locked tree");
}

const eslintConfigPath = [
  "eslint.config.js",
  "eslint.config.mjs",
  "eslint.config.cjs"
].map((name) => join(root, name)).find((path) => existsSync(path));

if (!eslintConfigPath) {
  warn("no ESLint flat-config file found; npm run lint may not be usable with ESLint 9");
} else {
  const eslintConfig = await readFile(eslintConfigPath, "utf8");
  const hasRulesOrPresets =
    /\brules\s*:/m.test(eslintConfig) ||
    /eslint-config-next|next\/core-web-vitals|@typescript-eslint|recommended/i.test(eslintConfig);
  if (hasRulesOrPresets) {
    pass("ESLint config declares rules or a recognized preset");
  } else {
    warn("ESLint config contains no recognizable rules/preset; npm run lint may pass without meaningful code analysis");
  }
}

const sourceFiles = await walk(join(root, "src"));
const codeFiles = sourceFiles.filter((x) =>
  [".ts", ".tsx", ".js", ".jsx"].includes(extname(x))
);

const escaped = [];
for (const file of codeFiles) {
  const text = await readFile(file, "utf8");
  if (/\\n\\s*(async|const|let|var|return|export|import|function|if|for|while|class|type|interface|<)/.test(text)) {
    escaped.push(relative(root, file));
  }
}
if (escaped.length) fail("literal escaped-newline source artifacts: " + escaped.join(", "));
else pass("no literal escaped-newline source artifacts");

// Гейт актуальности индекса знаний (docs/KNOWLEDGE-INDEX.md): если seeds/content/**
// меняли, а шарды/манифест не пересобирали, CI остаётся зелёным, а ИИ-репетитор
// отдаёт устаревшие чанки. build_index.mjs --check ничего не пишет, только сравнивает.
if (existsSync(join(root, "tools/knowledge/build_index.mjs"))) {
  const r = spawnSync(process.execPath, ["tools/knowledge/build_index.mjs", "--check"], {
    cwd: root,
    stdio: "pipe",
    encoding: "utf8"
  });
  if (r.status === 0) pass("knowledge index is up to date (build_index.mjs --check)");
  else {
    const output = ((r.stdout || "") + (r.stderr || "")).trim();
    fail("knowledge index is stale; run `npm run knowledge:build` (node tools/knowledge/build_index.mjs)" +
      (output ? "\n" + output : ""));
  }
} else {
  warn("tools/knowledge/build_index.mjs not found; knowledge index freshness not checked");
}

const proxyPath = join(root, "src/app/api/v1/[...path]/route.ts");
if (existsSync(proxyPath)) {
  const proxy = await readFile(proxyPath, "utf8");
  if (proxy.includes("CLOUDFLARE_API_ORIGIN") && proxy.includes("cloudflare-only")) pass("Vercel -> Cloudflare-only API proxy contract present");
  else fail("Vercel API proxy is not pinned to the Cloudflare-only contract");
}

const apiClientPath = join(root, "src/lib/api.ts");
// D5: клиент разложен на src/lib/api/* — аудит читает всю поверхность
// (бочонок + модули), иначе маркеры контрактов теряются.
const apiModulesDir = join(root, "src/lib/api");
let apiModuleSources = [];
if (existsSync(apiModulesDir)) {
  for (const name of (await readdir(apiModulesDir)).filter((name) => name.endsWith(".ts"))) {
    apiModuleSources.push(await readFile(join(apiModulesDir, name), "utf8"));
  }
}
// Объединённая поверхность клиента: бочонок + все модули D5-разбиения.
let apiClient = existsSync(apiClientPath) ? await readFile(apiClientPath, "utf8") : "";
for (const source of apiModuleSources) apiClient += "\n" + source;
{
  // The scope itself is derived in the session module; the cache must bypass it
  // when the token is opaque or malformed.
  const sessionPath = join(root, "src/lib/auth/session.ts");
  const sessionClient = existsSync(sessionPath) ? await readFile(sessionPath, "utf8") : "";
  const scopeIsGuarded =
    sessionClient.includes("Никогда не делим bucket кэша между непрозрачными или битыми токенами") &&
    sessionClient.includes("if (!part) return null;") &&
    sessionClient.includes("export function currentUserScope()");
  if (apiClient.includes("const userScope = currentUserScope();") &&
      // Обход кэша: либо повторный вызов api, либо прямой apiOnce — смысл один,
      // но после разбиения клиента кэш живёт в apiOnce.
      (apiClient.includes("if (userScope === null) return api<T>(path, options);") ||
       apiClient.includes("if (userScope === null) return apiOnce<T>(path, options);")) &&
      scopeIsGuarded) {
    pass("API cache bypasses malformed/opaque token scopes");
  } else {
    fail("API cache may share a cache scope for malformed/opaque tokens");
  }
}

// Контракт приватных кэшей — по той же объединённой поверхности apiClient.
{
  const clearsUserScopedCaches = ["function clearUserScopedCaches()", "trainerImageCache.clear()", "materialFileCache.clear()", "trainerCardCache.clear()"].every((marker) => apiClient.includes(marker));
  const doesNotCacheSignedUrls = apiClient.includes('meta.mode === "presigned" || meta.mode === "upstash-blob" || Number(meta.expires_in) > 0');
  const bypassesHttpCache = apiClient.includes('cache: "no-store"');
  if (clearsUserScopedCaches && doesNotCacheSignedUrls && bypassesHttpCache) {
    pass("private trainer/material caches are user-scoped and signed URLs are not cached");
  } else {
    fail("private media cache isolation or presigned URL expiry guard is missing");
  }
}

const appFiles = await walk(join(root, "src/app"));
const compatHits = [];
for (const file of appFiles.filter((x) => [".ts", ".tsx", ".js", ".jsx"].includes(extname(x)))) {
  const text = await readFile(file, "utf8");
  if (text.includes("/api-compat/")) compatHits.push(relative(root, file));
}
if (compatHits.length) fail("retired /api-compat calls remain in frontend: " + compatHits.join(", "));
else pass("no retired /api-compat calls in frontend");

const viewerPath = join(root, "src/components/media/ImageLightbox.tsx");
if (existsSync(viewerPath)) {
  const text = await readFile(viewerPath, "utf8");
  if (text.includes("createPortal") && text.includes("document.body")) {
    pass("media viewer is portaled to document.body");
  } else {
    fail("media viewer is not using a body portal; mobile/embedded stacking contexts may constrain the viewport");
  }
}

const proxyPathForHeaders = join(root, "src/app/api/v1/[...path]/route.ts");
if (existsSync(proxyPathForHeaders)) {
  const text = await readFile(proxyPathForHeaders, "utf8");
  if (text.includes('"location"')) pass("Vercel API proxy preserves backend redirects");
  else fail("Vercel API proxy does not preserve backend Location redirects");
}

if (existsSync(proxyPathForHeaders)) {
  const text = await readFile(proxyPathForHeaders, "utf8");
  if (text.includes('import { protectTrainingPayload }') &&
      text.includes('protectTrainingPayload(payload, req.method.toUpperCase(), sub)') &&
      !text.includes("safeTrainerQuestion(") && !text.includes("trainerFallback(")) {
    pass("training response sanitization uses a defined helper and unmigrated trainer routes are not dereferenced");
  } else {
    fail("training response sanitizer or trainer 404 handling references an unavailable helper");
  }
  if (text.includes('message: "Cloudflare API недоступен"') &&
      !text.includes('message: msg') && !text.includes('error: String(error)')) {
    pass("proxy 502 response does not expose raw upstream exception messages");
  } else {
    fail("proxy 502 response may expose internal upstream exception details");
  }

  // Ревью H2 + MIGRATE-16: хост по умолчанию и hosts автора удалены — origin только из env CLOUDFLARE_API_ORIGIN,
  // без зашитого DEFAULT_* и без .workers.dev в исходнике прокси.
  if (text.includes('const CLOUDFLARE_UPSTREAM = secureCloudflareOrigin(process.env.CLOUDFLARE_API_ORIGIN || "")') &&
      !text.includes('DEFAULT_CLOUDFLARE_API_ORIGIN') &&
      !text.includes('.workers.dev') &&
      !text.includes('medbiohim-api-shadow') &&
      text.includes('url.protocol !== "https:"') &&
      text.includes('url.username || url.password')) {
    pass("Cloudflare defaults to the canonical production Worker and rejects insecure proxy origins");
  } else {
    fail("Cloudflare production origin or HTTPS-only proxy origin guard is missing");
  }

  if (text.includes('async function isCanonicalAdminRequest') &&
      text.includes('select", "roles(code)"') &&
      text.includes('x-mbh-transport-diagnostics') &&
      text.includes('x-mbh-transport-source')) {
    pass("transport diagnostics require a canonical database admin-role check");
  } else {
    fail("transport diagnostics may be exposed without canonical admin verification");
  }

  const failoverPolicy = await readFile(join(root, "src/lib/api-failover.mjs"), "utf8");
  if (failoverPolicy.includes('path === "/api/v1/files/upload" && code === "STORAGE_NOT_CONFIGURED"') &&
      failoverPolicy.includes('if (response.status !== 503) return false') &&
      failoverPolicy.includes('Never retry an arbitrary mutation')) {
    pass("file upload fallback is limited to its explicit pre-write storage guard");
  } else {
    fail("file upload fallback is not restricted to a known pre-write failure");
  }
}

const cloudflareWorkerRoot = join(root, "integrations/cloudflare-api");
const cloudflareWorkerEntry = join(cloudflareWorkerRoot, "src/index.js");
if (existsSync(cloudflareWorkerEntry)) {
  const workerSource = await readFile(cloudflareWorkerEntry, "utf8");
  const importPattern = /^import\s+.+?\s+from\s+["'](\.[^"']+)["'];?\s*$/gm;
  const missingWorkerImports = [];
  for (const match of workerSource.matchAll(importPattern)) {
    const specifier = match[1];
    const candidates = [specifier, specifier + ".js", join(specifier, "index.js")];
    if (!candidates.some((candidate) => existsSync(join(cloudflareWorkerRoot, "src", candidate)))) {
      missingWorkerImports.push(specifier);
    }
  }
  if (missingWorkerImports.length) {
    fail("Cloudflare Worker imports missing from source bundle: " + missingWorkerImports.join(", "));
  } else {
    pass("Cloudflare Worker entry imports resolve to checked-in source modules");
  }
  const workerPackage = join(cloudflareWorkerRoot, "package.json");
  const workerTests = join(cloudflareWorkerRoot, "test/index.test.js");
  if (existsSync(workerPackage) && existsSync(workerTests)) {
    const packageText = await readFile(workerPackage, "utf8");
    if (packageText.includes('"test"') && packageText.includes('node --test')) {
      pass("Cloudflare Worker has a Node test command and router tests");
    } else {
      fail("Cloudflare Worker package is missing its node test command");
    }
  } else {
    fail("Cloudflare Worker package or router test entry is missing");
  }
} else {
  fail("Cloudflare Worker entry module is missing");
}

const homeworkPage = join(root, "src/app/homework/page.tsx");
if (existsSync(homeworkPage)) {
  const text = await readFile(homeworkPage, "utf8");
  if (text.includes("@/lib/mock-data")) fail("production homework page still imports mock-data");
  else pass("homework page uses API-only data");
}

const retiredPaths = [
  "frontend",
  "spaceweb_upload",
  "src/lib/mock-data.ts",
  "src/components/ui/Sparkline.tsx",
  "src/lib/chemistry/fixtures.ts",
];
for (const retired of retiredPaths) {
  if (existsSync(join(root, retired))) fail("retired artifact remains: " + retired);
}
if (!retiredPaths.some((p) => existsSync(join(root, p)))) pass("retired mock/shadow artifacts removed");

if (existsSync(join(root, "api/index.php"))) {
  fail("legacy root api/index.php exists; architecture expects Next proxy -> SpaceWeb");
} else {
  pass("no legacy root api/index.php");
}

console.log("\nProduction compilation:");
run(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "typecheck"], "TypeScript");
run(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"], "Next.js production build", { CIRCLE_NODE_TOTAL: process.env.CIRCLE_NODE_TOTAL || "2" });

console.log("\n==========================");
console.log("FAIL: " + failures + "  WARN: " + warnings);

if (failures) {
  console.error("DEPLOY STATUS: BLOCKED");
  process.exit(1);
}

console.log(warnings ? "DEPLOY STATUS: PASS WITH WARNINGS" : "DEPLOY STATUS: PASS");
