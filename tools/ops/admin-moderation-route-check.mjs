#!/usr/bin/env node
/**
 * Пак 28 / У-460: после деплоя пункт «Роли и быстрые фиксы» открывает заявки старост.
 *
 * Что проверяет:
 *   1) статически: пункт меню /admin/moderation в ADMIN_SECTIONS (один, с описанием
 *      «запросы старост»), страница admin/moderation → ModerationHub → вкладка
 *      «Запросы старост и фиксы» → ModerationPanel с h2 «Роли и быстрые фиксы» →
 *      ModerationRequests (только админу), хук тянет GET /staff/requests;
 *   2) на проде: GET /admin/moderation → 200, X-Matched-Path, HTML содержит
 *      «Модерация»; в задеплоенных JS-чанках есть строки вкладки и заголовка;
 *      сборка прода (X-Medbiohim-Build) совпадает с HEAD репозитория;
 *   3) живьём read-only: админ-сессия видит /staff/capabilities can.moderate и
 *      GET /staff/requests can_review=true — ровно то, что зовёт панель.
 *
 * Запуск:
 *   node tools/ops/admin-moderation-route-check.mjs
 *   node tools/ops/admin-moderation-route-check.mjs --strict
 */
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  "../..",
);
const STRICT = process.argv.includes("--strict");
const PROD = String(process.env.MODERATION_PROD_ORIGIN || "https://medbiohim.vercel.app").replace(/\/+$/, "");

function loadEnv() {
  const file = path.join(ROOT, ".env.local");
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const index = line.indexOf("=");
    out[line.slice(0, index).trim()] = line
      .slice(index + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
  }
  return out;
}
const ENV = { ...loadEnv(), ...process.env };
const BASE = String(
  ENV.CLOUDFLARE_API_ORIGIN || "https://medbiohim-api.ryazansevegor.workers.dev/api/v1",
).replace(/\/+$/, "");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok === "skip" ? "○" : ok ? "✔" : "✖"} ${name} — ${detail}`);
}
function read(rel) {
  const file = path.join(ROOT, rel);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

console.log("== У-460. «Роли и быстрые фиксы» → заявки старост: статическая проверка ==\n");

const nav = read("src/components/admin/AdminNav.tsx");
const navHits = (nav.match(/href:\s*"\/admin\/moderation"/g) || []).length;
check(
  "меню админки: ровно один пункт /admin/moderation",
  navHits === 1,
  `вхождений href: "/admin/moderation" — ${navHits}`,
);
check(
  "описание пункта говорит про запросы старост",
  /href:\s*"\/admin\/moderation"[^}]*desc:\s*"[^"]*запросы старост/.test(nav),
  "desc: «Заявки в атлас, очередь Мастерской и запросы старост: общий вход.»",
);
check(
  "у страницы /admin/moderation есть page.tsx",
  existsSync(path.join(ROOT, "src/app/admin/moderation/page.tsx")),
  "src/app/admin/moderation/page.tsx",
);

const page = read("src/app/admin/moderation/page.tsx");
check(
  "страница монтирует ModerationHub и имеет h1 «Модерация»",
  /<ModerationHub\s*\/>/.test(page) && /<h1[^>]*>[\s\S]{0,200}Модерация/.test(page),
  "page-title h1 «Модерация» + <ModerationHub />",
);

const hub = read("src/components/admin/ModerationHub.tsx");
check(
  "вкладка «Запросы старост и фиксы» открывает ModerationPanel",
  /Запросы старост и фиксы/.test(hub) &&
    /tab === "fixes" \? <ModerationPanel \/> : null/.test(hub) &&
    /type Tab = "atlas" \| "workshop" \| "fixes"/.test(hub),
  "ModerationHub: tab fixes → <ModerationPanel />",
);

const panel = read("src/components/admin/panels/ModerationPanel.tsx");
check(
  "панель: h2 «Роли и быстрые фиксы» и список «Запросы старост»",
  /<h2[^>]*>Роли и быстрые фиксы<\/h2>/.test(panel) &&
    /<ModerationRequests/.test(panel) &&
    /isAdmin &&/.test(panel),
  "h2 «Роли и быстрые фиксы»; ModerationRequests только при isAdmin",
);

const hook = read("src/components/admin/panels/useModerationPanel.ts");
check(
  "хук панели: загружает /staff/requests и умеет одобрять/отклонять",
  /staffRequests\(/.test(hook) && /staffReviewRequest\(/.test(hook) && /staffCapabilities\(/.test(hook),
  "useModerationPanel: staffCapabilities + staffRequests + staffReviewRequest",
);
check(
  "уведомление старосты ведёт на /admin/moderation",
  /notifyManagers\(c,\s*"Новый запрос от старосты"/.test(read("workers/api/src/routes/staff/02-requests.ts")) &&
    /"\/admin\/moderation"/.test(read("workers/api/src/routes/staff/02-requests.ts")),
  "02-requests.ts: notifyManagers(…, \"/admin/moderation\")",
);

console.log("\n== Живой прод ==\n");

const pageResponse = await fetch(`${PROD}/admin/moderation`, { redirect: "manual" });
const html = await pageResponse.text();
const matchedPath = pageResponse.headers.get("x-matched-path") || "";
const build = pageResponse.headers.get("x-medbiohim-build") || "";
let head = "";
try {
  head = execFileSync("git", ["-C", ROOT.replace(/\\/g, "/"), "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
} catch {
  /* git недоступен */
}
check(
  "GET /admin/moderation → 200",
  pageResponse.status === 200,
  `HTTP ${pageResponse.status}, X-Matched-Path: ${matchedPath || "—"}, ${html.length} Б HTML`,
);
check(
  "HTML страницы содержит заголовок «Модерация»",
  html.includes("Модерация"),
  "клиентский shell отдаёт «Модерация» (остальное рисует JS после входа)",
);
check(
  "прод собран из текущего HEAD",
  Boolean(build) && (!head || build.startsWith(head.slice(0, 12)) || head.startsWith(build.slice(0, 12))),
  `X-Medbiohim-Build: ${build.slice(0, 12) || "—"}…, HEAD: ${head.slice(0, 12) || "—"}…`,
);

const chunkPaths = [...new Set([...html.matchAll(/\/_next\/static\/[^"\\]+\.js/g)].map((m) => m[0]))].slice(0, 60);
let deployedTab = false;
let deployedHeading = false;
let fetched = 0;
for (let index = 0; index < chunkPaths.length; index += 6) {
  const batch = chunkPaths.slice(index, index + 6);
  const texts = await Promise.all(
    batch.map((chunk) =>
      fetch(`${PROD}${chunk}`)
        .then((response) => (response.ok ? response.text() : ""))
        .catch(() => ""),
    ),
  );
  for (const text of texts) {
    fetched += 1;
    if (text.includes("Запросы старост и фиксы")) deployedTab = true;
    if (text.includes("Роли и быстрые фиксы")) deployedHeading = true;
  }
}
check(
  "в задеплоенных JS-чанках есть вкладка «Запросы старост и фиксы»",
  deployedTab,
  `${chunkPaths.length} чанков, прочитано ${fetched}`,
);
check(
  "в задеплоенных JS-чанках есть заголовок «Роли и быстрые фиксы»",
  deployedHeading,
  "ModerationPanel попал в прод-сборку",
);

async function req(pathname, { method = "GET", token = "", body } = {}) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(BASE + pathname, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try {
    json = await response.json();
  } catch {
    /* не JSON */
  }
  return { status: response.status, json };
}

const guest = await req("/staff/requests");
check("гость GET /staff/requests → 401", guest.status === 401, `HTTP ${guest.status}`);

const email = ENV.TEST_USER_EMAIL || ENV.SMOKE_EMAIL;
const password = ENV.TEST_USER_PASSWORD || ENV.SMOKE_PASSWORD;
let token = "";
if (email && password) {
  const login = await req("/auth/login", { method: "POST", body: { email, password } });
  token = login.json?.data?.access_token || login.json?.data?.session?.access_token || "";
  check("вход QA-сессии", login.status === 200 && Boolean(token), `HTTP ${login.status}`);
} else {
  check("вход QA-сессии", "skip", "нет TEST_USER_EMAIL/PASSWORD в окружении");
}

if (token) {
  const cap = await req("/staff/capabilities", { token });
  check(
    "админ: /staff/capabilities can.moderate=true",
    cap.status === 200 && cap.json?.data?.can?.moderate === true,
    `HTTP ${cap.status}, can.moderate=${cap.json?.data?.can?.moderate}`,
  );
  const requests = await req("/staff/requests?status=pending", { token });
  const items = requests.json?.data?.items ?? [];
  check(
    "админ: GET /staff/requests?status=pending → 200, can_review=true",
    requests.status === 200 && requests.json?.data?.can_review === true,
    `HTTP ${requests.status}, can_review=${requests.json?.data?.can_review}, ожидающих ${items.length}`,
  );
  check(
    "клик по вкладке в браузере под админом",
    "skip",
    "в скрипте нет браузерной сессии; статически цепочка и прод-чанки проверены — ручной шаг: /admin → Модерация → вкладка «Запросы старост и фиксы» → h2 «Роли и быстрые фиксы»",
  );
}

const failed = results.filter((row) => row.ok === false);
const skipped = results.filter((row) => row.ok === "skip");
console.log(
  `\nИтог У-460: ✔ ${results.filter((row) => row.ok === true).length}, ✖ ${failed.length}, ○ ${skipped.length}` +
    (failed.length ? `; FAIL: ${failed.map((row) => row.name).join("; ")}` : ""),
);
process.exit(STRICT && failed.length ? 1 : 0);
