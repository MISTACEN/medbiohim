#!/usr/bin/env node
/**
 * Пак 27 / У-640: реальный офлайн и истечение токена — /offline.html, outbox,
 * refresh.
 *
 * Скрипт проверяет:
 *   1) статику офлайн-контура: public/offline.html, public/sw.js, очередь
 *      outbox (client_id, лимит, порядок), refresh (single-flight, событие
 *      истечения);
 *   2) живые ответы прода: /offline.html и /sw.js отдаются, refresh без
 *      refresh-cookie → 401 INVALID_REFRESH + очистка кук, с мусорной cookie →
 *      401 INVALID_REFRESH (сессия истекает), /api/v1/auth/me без токена — 401;
 *   3) печатает ручной чек-лист DevTools Offline (его нельзя честно закрыть
 *      без браузера с сессией).
 *
 * Запуск:
 *   node tools/ops/offline-token-check.mjs
 *   node tools/ops/offline-token-check.mjs --strict
 *   node tools/ops/offline-token-check.mjs --base https://medbiohim.vercel.app
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  "../..",
);
const STRICT = process.argv.includes("--strict");
const args = new Map();
for (let i = 2; i < process.argv.length; i += 1) {
  if (process.argv[i].startsWith("--")) args.set(process.argv[i].slice(2), process.argv[i + 1] ?? "true");
}
const BASE = String(args.get("base") || process.env.OFFLINE_CHECK_BASE || "https://medbiohim.vercel.app").replace(/\/+$/, "");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "✔" : "✖"} ${name} — ${detail}`);
}
function read(rel) {
  const file = path.join(ROOT, rel);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

console.log("== У-640. Офлайн и истечение токена: статика ==\n");

const offlineHtml = read("public/offline.html");
check(
  "/offline.html — самостоятельная страница с кнопкой повтора",
  offlineHtml.includes('<html lang="ru"') &&
    /location\.reload/.test(offlineHtml) &&
    !/<script[^>]+src=/.test(offlineHtml) &&
    !/<link[^>]+href=/.test(offlineHtml),
  "без внешних JS/CSS, есть «Повторить»",
);

const sw = read("public/sw.js");
check(
  "sw.js кэширует /offline.html и подменяет навигацию офлайн",
  /cache\.add\(\s*["']\/offline\.html["']\s*\)/.test(sw) &&
    /request\.mode\s*===\s*["']navigate["']/.test(sw) &&
    /cache\.match\(\s*["']\/offline\.html["']\s*\)/.test(sw),
  "install → cache.add; navigate → сеть, затем кэш",
);
const guard = sw.indexOf('url.pathname.startsWith("/api/")');
const navigate = sw.indexOf('request.mode === "navigate"');
check(
  "API, /auth/ и login — только сеть; не-GET не перехватываются",
  guard > -1 && navigate > -1 && guard < navigate &&
    /\/auth\//.test(sw) && /login/.test(sw) && /request\.method\s*!==\s*["']GET["']/.test(sw),
  "исключения стоят до ветки навигации",
);

const queue = read("src/lib/offline/queue.ts");
check(
  "outbox: origin=user, client_id, лимит 200, порядок и снятие 4xx",
  /OUTBOX_ORIGIN\s*=\s*["']user["']/.test(queue) &&
    /client_id/.test(queue) &&
    /OUTBOX_LIMIT\s*=\s*200/.test(queue) &&
    /retryable/.test(queue),
  "queue.ts",
);
check(
  "outbox: IndexedDB v2 с апгрейдом object store",
  /DB_VERSION\s*=\s*2/.test(read("src/lib/offline/db.ts")) &&
    /onupgradeneeded/.test(read("src/lib/offline/db.ts")),
  "db.ts",
);
check(
  "outbox: flush реиспользует один прогон (без параллельных дублей)",
  /if \(flushing\) return flushing/.test(read("src/lib/offline/index.ts")),
  "index.ts",
);

const session = read("src/lib/auth/session.ts");
check(
  "refresh: single-flight + событие истечения сессии + /api/auth/refresh",
  /refreshPromise/.test(session) &&
    /SESSION_EXPIRED_EVENT/.test(session) &&
    /\/api\/auth\/refresh/.test(session) &&
    /expireSession\(/.test(session),
  "session.ts",
);
const refreshRoute = read("src/app/api/auth/refresh/route.ts");
check(
  "серверный refresh: single-flight; без cookie → 401 + очистка кук, битая cookie → 422",
  /inFlightRefreshes/.test(refreshRoute) &&
    /INVALID_REFRESH/.test(refreshRoute) &&
    /if \(!refreshValue\) \{[\s\S]*?clearAuthCookies\(jsonError\(401, "INVALID_REFRESH"/.test(refreshRoute) &&
    /jsonError\(422, "INVALID_COOKIE"/.test(refreshRoute),
  "src/app/api/auth/refresh/route.ts",
);
check(
  "refresh: межвкладочная шина (BroadcastChannel + метка)",
  /BroadcastChannel/.test(read("src/lib/auth/refresh-bus.ts")) &&
    /mbh_auth_refresh_at/.test(read("src/lib/auth/refresh-bus.ts")),
  "refresh-bus.ts",
);
check(
  "тесты контура на месте",
  ["src/lib/__tests__/offline-queue.test.ts", "src/lib/auth/__tests__/refresh.test.ts",
   "src/lib/__tests__/session.test.ts", "test/sw-offline-fallback.test.mjs", "e2e/reload-auth.spec.ts"]
    .every((rel) => existsSync(path.join(ROOT, rel))),
  "offline-queue, refresh, session, sw-offline-fallback, reload-auth",
);

console.log(`\n== Живые проверки прода (${BASE}) ==\n`);

async function fetchText(pathname, init) {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(BASE + pathname, { redirect: "manual", ...init });
      const text = await response.text();
      const setCookie = typeof response.headers.getSetCookie === "function"
        ? response.headers.getSetCookie()
        : [response.headers.get("set-cookie") || ""];
      return { status: response.status, text, type: response.headers.get("content-type") || "", cookies: setCookie.join("\n") };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

try {
  const off = await fetchText("/offline.html");
  check(
    "прод /offline.html → 200, текст и кнопка повтора",
    off.status === 200 && off.text.includes("location.reload") && /офлайн|нет подключения|нет связи/i.test(off.text),
    `HTTP ${off.status}, ${off.type}, ${off.text.length} Б`,
  );
  const swLive = await fetchText("/sw.js");
  check(
    "прод /sw.js → 200, содержит /offline.html и navigate",
    swLive.status === 200 && swLive.text.includes("/offline.html") && swLive.text.includes("navigate"),
    `HTTP ${swLive.status}, ${swLive.text.length} Б`,
  );
} catch (error) {
  check("прод /offline.html и /sw.js", false, `сеть недоступна: ${error.message}`);
}

try {
  const noCookie = await fetchText("/api/auth/refresh", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  check(
    "refresh без refresh-cookie → 401 INVALID_REFRESH + очистка кук",
    noCookie.status === 401 &&
      noCookie.text.includes("INVALID_REFRESH") &&
      /Max-Age=0/i.test(noCookie.cookies),
    `HTTP ${noCookie.status}`,
  );
  const badCookie = await fetchText("/api/auth/refresh", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: "mb_rt=not-a-real-token" },
    body: "{}",
  });
  check(
    "refresh с отвергнутой cookie → 401 INVALID_REFRESH (сессия истекает)",
    badCookie.status === 401 && badCookie.text.includes("INVALID_REFRESH"),
    `HTTP ${badCookie.status}`,
  );
  const guest = await fetchText("/api/v1/auth/me");
  check("истёкший/отсутствующий Bearer → 401 на /api/v1/auth/me", guest.status === 401, `HTTP ${guest.status}`);
} catch (error) {
  check("прод refresh/401", false, `сеть недоступна: ${error.message}`);
}

console.log("\n== Ручной прогон (DevTools, ~10 минут) ==");
console.log("1. Открыть прод, войти студентом, открыть лекцию (текст кэшируется) и тренажёр.");
console.log("2. DevTools → Network → Offline (или Application → Service Workers → Offline).");
console.log("3. Перейти на ранее открытую страницу: не белый экран; при промахе кэша — /offline.html.");
console.log("4. Проверить /offline.html напрямую: кнопка «Повторить» перезагружает страницу.");
console.log("5. Ответить в тренажёре офлайн: запись уходит в outbox (Application → IndexedDB");
console.log("   → medbiohim-offline → outbox), UI не падает; вернуть сеть — очередь уходит по порядку");
console.log("   без дублей (client_id).");
console.log("6. Истечение токена: удалить cookie mb_at/mb_rt (Application → Cookies) и обновить");
console.log("   страницу → редирект на /login; при живом refresh-cookie — один POST /api/auth/refresh");
console.log("   и продолжение работы без повторного входа.");
console.log("7. Записать результат в docs/QA-PACK-27-2026-12-17.md (раздел У-640).");

const failed = results.filter((row) => !row.ok);
console.log(
  `\nИтог У-640: ${results.length - failed.length}/${results.length} ✔` +
    (failed.length ? `; FAIL: ${failed.map((row) => row.name).join("; ")}` : ""),
);
process.exit(STRICT && failed.length ? 1 : 0);
