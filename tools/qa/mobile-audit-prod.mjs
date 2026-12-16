#!/usr/bin/env node
/**
 * Пак 19 / стр.126: живой мобильный прогон прода (390×844 и 320×568).
 *
 * Использует AUDIT_JS из tools/qa/mobile-audit.mjs и логинится тестовым
 * студентом из .env.local (TEST_USER_EMAIL / TEST_USER_PASSWORD), чтобы
 * проверить не только публичные, но и закрытые страницы.
 *
 * Запуск:
 *   node tools/qa/mobile-audit-prod.mjs
 *   E2E_BASE=https://medbiohim.vercel.app MOBILE_OUT=C:/tmp/mob node tools/qa/mobile-audit-prod.mjs
 *
 * Ничего не меняет на проде: только GET страниц и замер вёрстки.
 */
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { AUDIT_JS } from "./mobile-audit.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../..");
const BASE = (process.env.E2E_BASE || "https://medbiohim.layero.app").replace(/\/+$/, "");
const OUT = process.env.MOBILE_OUT || path.join(os.tmpdir(), "mbh-mobile-audit");
const RUN_AUTH = process.env.MOBILE_NO_AUTH !== "1";

function envVal(key) {
  if (process.env[key]) return process.env[key];
  const file = path.join(ROOT, ".env.local");
  if (!existsSync(file)) return "";
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (line.startsWith(`${key}=`)) return line.slice(key.length + 1).trim().replace(/^["']|["']$/g, "");
  }
  return "";
}

const EMAIL = process.env.E2E_EMAIL || envVal("TEST_USER_EMAIL");
const PASSWORD = process.env.E2E_PASSWORD || envVal("TEST_USER_PASSWORD");

const VIEWPORTS = [
  { name: "390x844", width: 390, height: 844 },
  { name: "320x568", width: 320, height: 568 },
];

const PUBLIC_ROUTES = ["/", "/login", "/subjects", "/library"];
const AUTH_ROUTES = ["/study", "/schedule", "/cards", "/tests", "/atlas", "/settings", "/community", "/tools"];

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true });
const results = [];
let authOk = false;

async function auditPage(page, route, vp) {
  await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2200);
  const raw = await page.evaluate(AUDIT_JS).catch((e) => JSON.stringify({ error: String(e) }));
  let data;
  try { data = JSON.parse(raw); } catch { data = { error: String(raw).slice(0, 200) }; }
  const shot = path.join(OUT, `${vp.name}${route.replace(/\//g, "_") || "_root"}.png`);
  await page.screenshot({ path: shot, fullPage: false }).catch(() => {});
  return { route, viewport: vp.name, screenshot: shot, ...data };
}

for (const vp of VIEWPORTS) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  });
  const page = await context.newPage();

  for (const route of PUBLIC_ROUTES) {
    results.push(await auditPage(page, route, vp));
  }

  if (RUN_AUTH && EMAIL && PASSWORD) {
    await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const emailInput = page.locator('input[type="email"], input[name="email"]').first();
    if (await emailInput.count()) {
      await emailInput.fill(EMAIL).catch(() => {});
      await page.locator('input[type="password"]').first().fill(PASSWORD).catch(() => {});
      await Promise.all([
        page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 25000 }).catch(() => {}),
        page.keyboard.press("Enter"),
      ]);
      await page.waitForTimeout(2000);
      authOk = !page.url().includes("/login");
    }
    if (authOk) {
      for (const route of AUTH_ROUTES) {
        results.push(await auditPage(page, route, vp));
      }
    }
  }
  await context.close();
}

await browser.close();

const summary = {
  base: BASE,
  at: new Date().toISOString(),
  authOk,
  pages: results.length,
  report: results,
};
const reportPath = path.join(OUT, "report.json");
writeFileSync(reportPath, JSON.stringify(summary, null, 1));

for (const r of results) {
  const issues = [];
  if (r.overflowX > 0) issues.push(`overflowX=${r.overflowX}`);
  if ((r.overflowNodes || []).length) issues.push(`overflowNodes=${r.overflowNodes.length}`);
  if ((r.smallTargets || []).length) issues.push(`smallTargets=${r.smallTargets.length}`);
  if ((r.smallInputs || []).length) issues.push(`smallInputs=${r.smallInputs.length}`);
  if ((r.bigFixed || []).length) issues.push(`bigFixed=${r.bigFixed.length}`);
  if ((r.tinyText || []).length) issues.push(`tinyText=${r.tinyText.length}`);
  if (r.error) issues.push(`error=${r.error}`);
  console.log(`${r.viewport} ${r.route}: ${issues.length ? issues.join(" ") : "ok"}`);
}
console.log(`auth=${authOk ? "ok" : "skip/fail"} страниц=${results.length} отчёт=${reportPath}`);
