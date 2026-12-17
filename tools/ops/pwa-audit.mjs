#!/usr/bin/env node
/**
 * Пак 20, стр. 127: проверка PWA и работы при нестабильном интернете.
 *
 * Скрипт сверяет статику PWA-контура (manifest, service worker, офлайн-страница,
 * регистрация, экономия трафика) и, если не передан --offline, живые ответы
 * прода: /manifest.webmanifest, /sw.js, /offline.html, /api/v1/health и все
 * ассеты из manifest (иконки, скриншоты).
 *
 * Запуск:
 *   node tools/ops/pwa-audit.mjs                 # статика + прод
 *   node tools/ops/pwa-audit.mjs --offline       # только статика
 *   node tools/ops/pwa-audit.mjs --base=http://localhost:3000
 *   node tools/ops/pwa-audit.mjs --json out.json
 *
 * Код возврата 1, если есть проваленные проверки.
 */
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const arg = (name, fallback) => {
  const flag = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(flag));
  if (found) return found.slice(flag.length);
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return fallback;
};
const hasFlag = (name) => process.argv.includes(`--${name}`);

const OFFLINE = hasFlag("offline");
const BASE = arg("base", process.env.PWA_AUDIT_BASE || "https://medbiohim.vercel.app").replace(/\/$/, "");
const JSON_OUT = arg("json", "");

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "✔" : "✖"} ${name}${detail ? ` — ${detail}` : ""}`);
}
async function read(rel) {
  const file = path.join(ROOT, rel);
  return existsSync(file) ? readFile(file, "utf8") : "";
}

console.log("== Пак 20 / стр. 127. PWA и нестабильный интернет ==\n");
console.log("Статика:");

const manifestSrc = await read("src/app/manifest.ts");
check("manifest.ts: standalone, start_url, scope, ru", /display:\s*"standalone"/.test(manifestSrc) && /start_url:\s*"\/"/.test(manifestSrc) && /scope:\s*"\/"/.test(manifestSrc) && /lang:\s*"ru"/.test(manifestSrc), "src/app/manifest.ts");
check("manifest.ts: PNG 192/512 + maskable (без опоры на SVG)", /icon-192\.png/.test(manifestSrc) && /icon-512\.png/.test(manifestSrc) && /purpose:\s*"maskable"/.test(manifestSrc), "растровые иконки и maskable");
const desktopAssets = [...manifestSrc.matchAll(/src:\s*"(\/[^"]+)"/g)].map((match) => match[1]);
const missingAssets = desktopAssets.filter((asset) => !existsSync(path.join(ROOT, "public", asset)));
check("все ассеты manifest есть в public/", desktopAssets.length > 0 && missingAssets.length === 0, `${desktopAssets.length} ассетов${missingAssets.length ? `, нет: ${missingAssets.join(", ")}` : ""}`);

const layout = await read("src/app/layout.tsx");
check("layout: manifest, themeColor, appleWebApp, PwaRegister, OfflineIndicator", layout.includes('manifest: "/manifest.webmanifest"') && layout.includes("themeColor") && layout.includes("appleWebApp") && layout.includes("<PwaRegister />") && layout.includes("<OfflineIndicator"), "метаданные и точки монтирования");

const sw = await read("public/sw.js");
const checks = {
  "кэш /offline.html при install (сбой кэша не отменяет установку)": /cache\.add\(\s*["']\/offline\.html["']\s*\)/.test(sw) && /\.catch\(\(\)\s*=>\s*\{\s*\}\)/.test(sw.slice(sw.indexOf('addEventListener("install"'), sw.indexOf('addEventListener("activate"'))),
  "activate чистит прежние версии кэша и забирает клиентов": /key\.startsWith\(CACHE_PREFIX\)\s*&&\s*key\s*!==\s*CACHE_NAME/.test(sw) && /clients\.claim\(\)/.test(sw),
  "навигация: сеть → кэш страницы → offline.html → 503-Response": /request\.mode\s*===\s*"navigate"/.test(sw) && /pages\.match\(request\)/.test(sw) && /cache\.match\(\s*["']\/offline\.html["']\s*\)/.test(sw) && /offlineResponse\(\)/.test(sw),
  "API, /auth/, login, /cdn-cgi/, sw.js — только сеть": ["/api/", "/auth/", "login", "/cdn-cgi/", "/sw.js"].every((token) => sw.includes(token)),
  "не-GET и чужие origin не перехватываются": /request\.method\s*!==\s*["']GET["']/.test(sw) && /url\.origin\s*!==\s*self\.location\.origin/.test(sw),
  "RSC (_next/data) не перехватывается": sw.includes("/_next/data/"),
  "код (js/css) — сеть первая, кэш как офлайн-фолбэк": /CODE_EXTENSIONS/.test(sw) && /if \(isCode\)/.test(sw),
  "картинки/шрифты — кэш первый + фоновая перепроверка": /IMMUTABLE_EXTENSIONS/.test(sw) && /REVALIDATED\.has\(request\.url\)/.test(sw),
  "Save-Data/2G-3G отключает фоновую перепроверку": /medbiohim:save-data/.test(sw) && /SAVE_DATA/.test(sw),
  "версия релиза входит в имя кэша": /searchParams\.get\("v"\)/.test(sw),
  "все ответы respondWith защищены от rejected promise": /function respondGuarded/.test(sw) && /offlineResponse/.test(sw),
};
for (const [name, ok] of Object.entries(checks)) check(`sw.js: ${name}`, ok);

const offlineHtml = await read("public/offline.html");
check("offline.html: самостоятельная ru-страница с кнопкой «Повторить»", offlineHtml.includes('<html lang="ru">') && /location\.reload/.test(offlineHtml) && !/<script[^>]+src=/.test(offlineHtml) && !/<link[^>]+href=/.test(offlineHtml), "без внешних JS/CSS");
check("offline.html: зеркало vercel ↔ layero сохраняет путь", /medbiohim\.vercel\.app/.test(offlineHtml) && /medbiohim\.layero\.app/.test(offlineHtml) && /location\.pathname/.test(offlineHtml), "запасной домен");

const register = await read("src/components/pwa/PwaRegister.tsx");
check("PwaRegister: /sw.js?v=<build>, scope /, Save-Data postMessage", /\/sw\.js\?v=\$\{encodeURIComponent\(BUILD_VERSION\)\}/.test(register) && /scope:\s*"\/"/.test(register) && /medbiohim:save-data/.test(register), "регистрация и экономия трафика");

const queue = await read("src/lib/offline/queue.ts");
check("outbox: origin=user, client_id, лимит 200, порядок и снятие 4xx", /OUTBOX_ORIGIN\s*=\s*"user"/.test(queue) && /client_id/.test(queue) && /OUTBOX_LIMIT\s*=\s*200/.test(queue) && /retryable/.test(queue), "офлайн-записи");

if (!OFFLINE) {
  console.log(`\nЖивой прод: ${BASE}`);
  async function head(url) {
    try {
      const response = await fetch(url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(15000), headers: { "user-agent": "medbiohim-pwa-audit/1" } });
      const type = response.headers.get("content-type") || "";
      const cache = response.headers.get("cache-control") || "";
      return { status: response.status, type, cache };
    } catch (error) {
      return { status: 0, type: "", cache: "", error: error?.message || "network" };
    }
  }
  const assets = new Set(desktopAssets);
  for (const endpoint of ["/manifest.webmanifest", "/sw.js", "/offline.html", "/api/v1/health", ...assets]) {
    const result = await head(BASE + endpoint);
    const ok = result.status === 200;
    const note = result.status === 0 ? `сеть: ${result.error}` : `HTTP ${result.status}, ${result.type.split(";")[0]}${result.cache ? `, cache-control: ${result.cache}` : ""}`;
    check(`прод ${endpoint}`, ok, note);
    if (endpoint === "/sw.js" && ok) {
      check("прод /sw.js обновляется (без долгого max-age)", !/max-age=\d{4,}/.test(result.cache), result.cache || "нет Cache-Control");
    }
  }
}

const failed = results.filter((item) => !item.ok);
console.log(`\nИтог: ${results.length} проверок, ✔ ${results.length - failed.length}, ✖ ${failed.length}${OFFLINE ? " (статика)" : ` (база ${BASE})`}`);
if (JSON_OUT) await writeFile(JSON_OUT, JSON.stringify({ base: OFFLINE ? null : BASE, generated_at: new Date().toISOString(), results }, null, 2));
if (failed.length > 0) process.exit(1);
