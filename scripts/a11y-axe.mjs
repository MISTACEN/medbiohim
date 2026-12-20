#!/usr/bin/env node
/**
 * У-139: axe-сканы ключевых страниц через @axe-core/playwright.
 *
 * Проходит по списку маршрутов из scripts/qa-regress-12.mjs (HTML-страницы гостя),
 * плюсом /a11y (pack-07, публичная страница доступности). Для каждого маршрута
 * открывает страницу в Chromium и гоняет axe (@axe-core/playwright); печатает
 * таблицу «маршрут · критичные/серьёзные · всего» и список правил с нарушениями.
 *
 * Только чтение: GET-страницы, без логина, без записи.
 *
 * Запуск:
 *   node scripts/a11y-axe.mjs                  # скан по --base (по умолчанию прод-layero)
 *   node scripts/a11y-axe.mjs --base=http://127.0.0.1:3000
 *   node scripts/a11y-axe.mjs --dry            # показать план и выйти (по умолчанию, если нет браузера)
 *
 * Флаги:
 *   --base=URL     база (по умолчанию env A11Y_BASE или QA_REGRESS_BASE, иначе
 *                  https://medbiohim.layero.app)
 *   --dry          печать плана без запуска браузера
 *
 * Отсутствие браузера (нет headless-shell и нет канала "chromium") → понятный
 * текст и план в --dry; exit 2. Результаты не должны падать по уровню severity —
 * скан только собирает находки (exit 0 с таблицей); падение какой-то страницы —
 * маршрут помечается ERROR, exit 1.
 */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const flag = `--${name}=`;
  const found = argv.find((value) => value.startsWith(flag));
  if (found) return found.slice(flag.length);
  const index = argv.indexOf(`--${name}`);
  if (index >= 0 && argv[index + 1] && !argv[index + 1].startsWith("--")) return argv[index + 1];
  return fallback;
};

const DRY = argv.includes("--dry");
const DEFAULT_BASE = "https://medbiohim.layero.app";
const base = (arg("base", process.env.A11Y_BASE || process.env.QA_REGRESS_BASE || DEFAULT_BASE)).replace(/\/+$/, "");

/**
 * Маршруты: HTML-страницы гостя из qa-regress-12.mjs (n=1…8, html: true)
 * + /a11y (pack-07). API-пробы из qa-regress-12 сюда не попадают: axe проверяет
 * страницы, а не ответы API.
 */
const ROUTES = [
  { n: 1, path: "/", name: "Гость: главная" },
  { n: 2, path: "/login", name: "Гость: страница входа" },
  { n: 3, path: "/study", name: "Гость: учёба (гейт входа)" },
  { n: 4, path: "/tests", name: "Гость: тесты и тренажёры" },
  { n: 5, path: "/trainers/diagnosticum", name: "Гость: диагностикум" },
  { n: 6, path: "/attestations", name: "Гость: аттестации" },
  { n: 7, path: "/library", name: "Гость: библиотека" },
  { n: 8, path: "/settings", name: "Гость: настройки (профиль)" },
  { n: 9, path: "/a11y", name: "Доступность и удобство (pack-07)" },
];

function printPlan() {
  console.log("a11y-axe: У-139, план скана (axe по маршрутам)");
  console.log(`база: ${base}`);
  console.log("\nмаршруты:");
  for (const route of ROUTES) {
    console.log(`  ${String(route.n).padStart(2)}  ${route.path.padEnd(38)} ${route.name}`);
  }
  console.log("\naxe (@axe-core/playwright): нарушения группируются по ruleId; критичные/серьёзные — выделены.");
  console.log("exit: 0 = скан выполнен (находки в таблице), 1 = маршрут упал, 2 = нет браузера/инфра.");
}

if (DRY) {
  printPlan();
  console.log("\n--dry: браузер не запускался, запросы не выполнялись.");
  process.exit(0);
}

const { chromium } = await import("playwright").catch(() => import("@playwright/test"));
const { AxeBuilder } = await import("@axe-core/playwright");

let browser;
let browserNote = "";
try {
  browser = await chromium.launch({ headless: true });
} catch (error) {
  browserNote = `headless-shell недоступен: ${String(error?.message || error).split("\n")[0]}`;
  try {
    browser = await chromium.launch({ headless: true, channel: "chromium" });
    browserNote = `headless-shell нет, использован канал "chromium" (см. docs/QA-E2E-PAGES-2026-12-20.md)`;
  } catch (error2) {
    console.error(`✖ браузер недоступен (headless-shell и channel "chromium"):`);
    console.error(`  headless-shell: ${browserNote}`);
    console.error(`  channel chromium: ${String(error2?.message || error2).split("\n")[0]}`);
    console.error("\nЗапустите: npx playwright install chromium");
    console.error("(или используйте chromium, установленный вашей машиной, так как channel 'chromium' нужен).");
    console.error("\n" + "--dry план:".padStart(2, " "));
    printPlan();
    process.exit(2);
  }
}

console.log(`a11y-axe: У-139, axe-сканы (read-only), база ${base}`);
if (browserNote) console.log(`запуск браузера: ${browserNote}`);

const findings = [];
let routeErrors = 0;

for (const route of ROUTES) {
  const url = `${base}${route.path}`;
  let result;
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
      await page.waitForTimeout(1500);
      const scan = await new AxeBuilder({ page }).analyze();
      result = { route, scan, error: null };
    } finally {
      await context.close().catch(() => {});
    }
  } catch (error) {
    result = { route, scan: null, error: String(error?.message || error).split("\n")[0] };
    routeErrors += 1;
  }
  findings.push(result);

  if (result.error) {
    console.log(`  ${String(route.n).padStart(2)}  ${route.path.padEnd(38)} ERROR  ${result.error}`);
    continue;
  }
  const violations = result.scan.violations ?? [];
  const critical = violations.filter((v) => v.impact === "critical" || v.impact === "serious");
  const worst = violations.map((v) => `${v.ruleId ?? v.id}(${v.impact})`).slice(0, 6);
  console.log(
    `  ${String(route.n).padStart(2)}  ${route.path.padEnd(38)} ${String(violations.length).padStart(2)} наруш.` +
    ` (критич/серьёз: ${critical.length})  ${worst.join(", ") || "—"}`,
  );
}

await browser.close().catch(() => {});

const totalViolations = findings.reduce((n, f) => n + (f.scan?.violations?.length ?? 0), 0);
const totalCritical = findings.reduce(
  (n, f) =>
    n + (f.scan?.violations?.filter((v) => v.impact === "critical" || v.impact === "serious").length ?? 0),
  0,
);
console.log(`\nитог: ${ROUTES.length} маршрутов, ${totalViolations} нарушений (${totalCritical} критичных/серьёзных), ошибок маршрутов: ${routeErrors}`);

process.exit(routeErrors > 0 ? 1 : 0);
