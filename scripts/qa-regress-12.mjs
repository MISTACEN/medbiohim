#!/usr/bin/env node
/**
 * У-641: регресс по 12 сценариям после деплоя — только чтение (GET).
 *
 * Скрипт делает 12 GET-проб по прод-хостам сайта (без входа, без записи в БД),
 * замеряет статус, время ответа и размер тела, и печатает таблицу
 * «сценарий · путь · ожидание · статус/мс · итог». Код возврата 1 — хотя бы
 * одна проба не совпала с ожиданием (годится для CI и для «проверил после
 * деплоя»).
 *
 * Сценарии — 12 ключевых маршрутов из брифа pack-74 (guest /, /login, /study,
 * /tests, диагностикум, /attestations, /library, настройки, health, knowledge
 * API, media, subjects API). Два маршрута из брифа исправлены на реальные пути
 * репозитория: /diagnostics → /trainers/diagnosticum, /profile → /settings
 * (страниц /diagnostics и /profile в src/app нет — обе отдают 404).
 * Соответствие 12 сценариям чек-листа R-01…R-12 — в
 * docs/QA-REGRESS-12-2026-12-20.md.
 *
 * Запуск (по умолчанию оба прод-хоста: layero.app и vercel.app):
 *   node scripts/qa-regress-12.mjs
 *   node scripts/qa-regress-12.mjs --base=https://medbiohim.vercel.app
 *   node scripts/qa-regress-12.mjs --timeout=20000
 *   node scripts/qa-regress-12.mjs --dry        # показать план, сети не касаться
 *
 * Флаги:
 *   --base=URL      один хост (по умолчанию env QA_REGRESS_BASE или оба прод-хоста)
 *   --timeout=MS    таймаут одной пробы в мс (по умолчанию 15000)
 *   --dry           напечатать список проб и выйти, не делая запросов
 *
 * Ожидания:
 *   страница гостя      → 200, в HTML есть «Медбиохим», нет error boundary
 *   закрытый API        → 401 (гейт пускает только своих)
 *   /api/media/<ключ>   → 401 или 404 (гость не получает файл; 200 — провал)
 *   /api/v1/health      → 200, в JSON есть ok/status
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
const DEFAULT_HOSTS = ["https://medbiohim.layero.app", "https://medbiohim.vercel.app"];
const baseArg = arg("base", process.env.QA_REGRESS_BASE || "");
const hosts = (baseArg ? [baseArg] : DEFAULT_HOSTS).map((value) => value.replace(/\/+$/, ""));
const timeoutMs = Number(arg("timeout", process.env.QA_REGRESS_TIMEOUT || "15000"));
const ERROR_BOUNDARY = "Не удалось показать страницу";
const SITE_MARKER = "Медбиохим";

/** 12 сценариев: путь + что считается успехом для гостя (без входа). */
const probes = [
  { n: 1, name: "Гость: главная", path: "/", expect: [200], html: true, checklist: "R-01" },
  { n: 2, name: "Гость: страница входа", path: "/login", expect: [200], html: true, checklist: "R-03" },
  { n: 3, name: "Гость: учёба (гейт входа)", path: "/study", expect: [200], html: true, checklist: "R-02" },
  { n: 4, name: "Гость: тесты и тренажёры", path: "/tests", expect: [200], html: true, checklist: "R-01" },
  { n: 5, name: "Гость: диагностикум", path: "/trainers/diagnosticum", expect: [200], html: true, checklist: "R-01" },
  { n: 6, name: "Гость: аттестации", path: "/attestations", expect: [200], html: true, checklist: "R-01" },
  { n: 7, name: "Гость: библиотека", path: "/library", expect: [200], html: true, checklist: "R-01" },
  { n: 8, name: "Гость: настройки (профиль)", path: "/settings", expect: [200], html: true, checklist: "R-02" },
  { n: 9, name: "API: health воркера", path: "/api/v1/health", expect: [200], json: true, checklist: "— (инфра)" },
  { n: 10, name: "API: индекс знаний (гейт)", path: "/api/v1/knowledge/manifest", expect: [401], checklist: "— (гейт)" },
  { n: 11, name: "API: медиа (гость не получает файл)", path: "/api/media/qa-regress-12-no-such-key", expect: [401, 404], checklist: "— (гейт)" },
  { n: 12, name: "API: каталог предметов (гейт)", path: "/api/v1/subjects", expect: [401], checklist: "— (гейт)" },
];

async function probe(host, item) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const response = await fetch(`${host}${item.path}`, {
      signal: controller.signal,
      redirect: "manual",
      headers: { accept: item.json ? "application/json" : "text/html,application/xhtml+xml" },
    });
    const ms = Date.now() - started;
    const body = await response.text();
    const bytes = new TextEncoder().encode(body).length;
    const issues = [];
    if (!item.expect.includes(response.status)) {
      issues.push(`статус ${response.status}, ждали ${item.expect.join("/")}`);
    }
    if (item.html) {
      if (!body.includes(SITE_MARKER)) issues.push("в HTML нет маркера сайта");
      if (body.includes(ERROR_BOUNDARY)) issues.push("error boundary на странице");
      if (bytes === 0) issues.push("пустое тело");
    }
    if (item.json && response.status === 200) {
      if (!body.includes("\"ok\"") && !body.includes("\"status\"")) issues.push("в JSON нет ok/status");
    }
    return { ...item, host, status: response.status, ms, bytes, ok: issues.length === 0, issues };
  } catch (error) {
    const ms = Date.now() - started;
    const reason = error?.name === "AbortError" ? `таймаут ${timeoutMs} мс` : String(error?.message || error).slice(0, 80);
    return { ...item, host, status: "ERR", ms, bytes: 0, ok: false, issues: [reason] };
  } finally {
    clearTimeout(timer);
  }
}

const shortHost = (host) => host.replace(/^https?:\/\//, "");

console.log(`qa-regress-12: У-641, GET-пробы без входа (только чтение), таймаут ${timeoutMs} мс`);
console.log(`хосты: ${hosts.join(", ")}`);

if (DRY) {
  console.log("\n--dry: запросы не выполняются. План проб:");
  for (const item of probes) {
    console.log(`  ${String(item.n).padStart(2)}  ${item.path.padEnd(42)} ждём ${item.expect.join("/")}  — ${item.name}`);
  }
  process.exit(0);
}

const results = [];
for (const host of hosts) {
  for (const item of probes) {
    results.push(await probe(host, item));
    console.log(`  · ${shortHost(host)} ${item.path} → ${results.at(-1).status} ${results.at(-1).ms} мс`);
  }
}

for (const host of hosts) {
  console.log(`\n=== ${shortHost(host)} ===`);
  console.log("№   сценарий                              путь                                     ждём     статус  мс      байт    итог");
  for (const row of results.filter((row) => row.host === host)) {
    console.log(
      `${String(row.n).padEnd(3)} ${row.name.padEnd(38)} ${row.path.padEnd(40)} ${row.expect.join("/").padEnd(8)} ${String(row.status).padStart(6)}  ${String(row.ms).padStart(6)}  ${String(row.bytes).padStart(7)}  ${row.ok ? "OK" : "FAIL"}`,
    );
  }
}

const failed = results.filter((row) => !row.ok);
console.log(`\nИтог: проб ${results.length}, OK ${results.length - failed.length}, FAIL ${failed.length}`);
for (const row of failed) {
  console.log(`  FAIL ${shortHost(row.host)} ${row.path}: ${row.issues.join("; ")}`);
}
process.exit(failed.length === 0 ? 0 : 1);
