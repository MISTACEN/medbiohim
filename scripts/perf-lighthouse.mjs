#!/usr/bin/env node
/**
 * У-386: замер производительности ключевых страниц через Lighthouse на 3G-профиле.
 *
 * Скрипт запускает настоящий Chrome (headless), прогоняет выбранные маршруты на
 * мобильном профиле с медленной сетью и складывает JSON-отчёты Lighthouse в
 * `perf-reports/` (каталог в .gitignore не входит — отчёты не коммитим).
 * В консоль печатается таблица: Performance score, LCP, INP, TBT, FCP, CLS, SI.
 *
 * Запуск (нужен установленный Chrome/Chromium; в CI/на сервере — CHROME_PATH):
 *   npm run perf:lighthouse                       # 3 маршрута на прод-хосте, профиль 3g
 *   node scripts/perf-lighthouse.mjs --dry        # только показать план, ничего не запускать
 *   node scripts/perf-lighthouse.mjs --base=http://localhost:3000 --preset=4g
 *   node scripts/perf-lighthouse.mjs --routes=/study,/tests --preset=desktop --html
 *
 * Флаги:
 *   --base=URL       базовый адрес (по умолчанию env PERF_BASE_URL или https://medbiohim.vercel.app)
 *   --routes=a,b,c   маршруты через запятую (по умолчанию: / , /study , /tests)
 *   --preset=3g|4g|desktop   сетевой/устройственный профиль (по умолчанию 3g — Slow 3G)
 *   --out=DIR        каталог отчётов (по умолчанию perf-reports в корне репозитория)
 *   --label=TEXT     суффикс к именам файлов (например, run2 или before)
 *   --runs=N         повторов на маршрут (по умолчанию 1; в таблицу идёт последний)
 *   --html           дополнительно сохранить HTML-отчёт рядом с JSON
 *   --inp            дополнительно измерить INP: после навигационного прогона
 *                    выполняется короткий timespan-прогон с синтетическими
 *                    взаимодействиями (клик, Tab, скролл) на загруженной странице
 *   --dry            показать план и выйти, не запуская браузер
 *
 * Ограничения измерения INP: Lighthouse считает INP только в timespan-режиме
 * (`supportedModes: ['timespan']`), поэтому в навигационном прогоне аудита
 * `interaction-to-next-paint` в отчёте нет и колонка INP = «n/a». С флагом
 * `--inp` значение берётся из дополнительного timespan-прогона с синтетическими
 * нажатиями — это оценка отзывчивости именно на этих взаимодействиях, а не
 * полевая метрика CrUX. Для полевого INP нужен RUM/Sentry-или-CrUX-данные.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const USAGE = `Использование: node scripts/perf-lighthouse.mjs [--base=URL] [--routes=/,/study,/tests]
  [--preset=3g|4g|desktop] [--out=DIR] [--label=TEXT] [--runs=N] [--html] [--inp] [--dry]`;

/**
 * Профили взяты из констант Lighthouse (lantern throttle profiles) — те же
 * цифры, что встроены в сам Lighthouse, но зафиксированы здесь, чтобы отчёт
 * был воспроизводим при обновлении пакета.
 *   mobileRegular3G = 700 kbps, RTT 300 мс, CPU ×4  → «Slow 3G» (по умолчанию)
 *   mobileSlow4G    = 1638.4 kbps, RTT 150 мс, CPU ×4 → профиль Lighthouse по умолчанию
 *   desktopDense4G  = 10240 kbps, RTT 40 мс, CPU ×1
 */
const PRESETS = {
  "3g": {
    title: "mobile · Slow 3G (700 kbps, RTT 300 мс, CPU ×4)",
    singleSession: false,
    settings: {
      formFactor: "mobile",
      screenEmulation: { mobile: true, width: 412, height: 823, deviceScaleFactor: 1.75, disabled: false },
      throttling: {
        rttMs: 300,
        throughputKbps: 700,
        requestLatencyMs: 1125,
        downloadThroughputKbps: 630,
        uploadThroughputKbps: 630,
        cpuSlowdownMultiplier: 4,
      },
    },
  },
  "4g": {
    title: "mobile · Slow 4G (1638 kbps, RTT 150 мс, CPU ×4)",
    singleSession: false,
    settings: {
      formFactor: "mobile",
      screenEmulation: { mobile: true, width: 412, height: 823, deviceScaleFactor: 1.75, disabled: false },
      throttling: {
        rttMs: 150,
        throughputKbps: 1638.4,
        requestLatencyMs: 562.5,
        downloadThroughputKbps: 1474.56,
        uploadThroughputKbps: 675,
        cpuSlowdownMultiplier: 4,
      },
    },
  },
  desktop: {
    title: "desktop · Dense 4G (10240 kbps, RTT 40 мс, CPU ×1)",
    singleSession: true,
    settings: {
      formFactor: "desktop",
      screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false },
      throttling: {
        rttMs: 40,
        throughputKbps: 10240,
        requestLatencyMs: 0,
        downloadThroughputKbps: 0,
        uploadThroughputKbps: 0,
        cpuSlowdownMultiplier: 1,
      },
    },
  },
};

const DEFAULT_ROUTES = ["/", "/study", "/tests"];
const DEFAULT_BASE = process.env.PERF_BASE_URL || "https://medbiohim.vercel.app";

function parseArgs(argv) {
  const opts = {
    base: DEFAULT_BASE,
    routes: DEFAULT_ROUTES,
    preset: "3g",
    out: "perf-reports",
    label: "",
    runs: 1,
    html: false,
    inp: false,
    dry: false,
  };
  const set = (key, value) => {
    if (opts[key] === undefined) throw new Error(`Неизвестный флаг --${key}`);
    opts[key] = value;
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      console.log(USAGE);
      process.exit(0);
    }
    if (arg === "--dry") { opts.dry = true; continue; }
    if (arg === "--html") { opts.html = true; continue; }
    if (arg === "--inp") { opts.inp = true; continue; }
    if (!arg.startsWith("--")) throw new Error(`Непонятный аргумент «${arg}»\n${USAGE}`);
    const eq = arg.indexOf("=");
    const key = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    let value = eq === -1 ? undefined : arg.slice(eq + 1);
    if (value === undefined) {
      value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) throw new Error(`У флага --${key} нет значения`);
      i++;
    }
    if (key === "routes") {
      set("routes", value.split(",").map((s) => s.trim()).filter(Boolean));
    } else if (key === "runs") {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 1) throw new Error("--runs должен быть целым ≥ 1");
      set("runs", n);
    } else {
      set(key, value);
    }
  }
  if (!opts.base.startsWith("http://") && !opts.base.startsWith("https://")) {
    throw new Error(`--base должен начинаться с http:// или https://: «${opts.base}»`);
  }
  if (!PRESETS[opts.preset]) {
    throw new Error(`Неизвестный профиль «${opts.preset}». Доступны: ${Object.keys(PRESETS).join(", ")}`);
  }
  if (!opts.routes.length) throw new Error("Список маршрутов пуст");
  return opts;
}

function toUrl(base, route) {
  if (/^https?:\/\//.test(route)) return route;
  return `${base.replace(/\/+$/, "")}/${route.replace(/^\/+/, "")}`;
}

function slugify(route) {
  const clean = route.replace(/^https?:\/\/[^/]+/, "").replace(/[?#].*$/, "") || "/";
  const slug = clean.replace(/^\/+|\/+$/g, "").replace(/[^a-zA-Z0-9а-яА-Я._-]+/g, "-");
  return slug || "home";
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function numeric(audit) {
  return audit && typeof audit.numericValue === "number" && Number.isFinite(audit.numericValue)
    ? audit.numericValue
    : null;
}

/** Достаёт метрики из lhr. Пустые значения — null, чтобы таблица не врала нулями. */
function extractMetrics(lhr) {
  const a = lhr.audits || {};
  const inpAudit = a["interaction-to-next-paint"];
  const inp = numeric(inpAudit);
  return {
    performance: typeof lhr.categories?.performance?.score === "number"
      ? Math.round(lhr.categories.performance.score * 100)
      : null,
    lcp: numeric(a["largest-contentful-paint"]),
    inp,
    inpNote: inp === null
      ? (inpAudit?.scoreDisplayMode ? `not measured (${inpAudit.scoreDisplayMode})` : "not measured")
      : "",
    tbt: numeric(a["total-blocking-time"]),
    fcp: numeric(a["first-contentful-paint"]),
    cls: numeric(a["cumulative-layout-shift"]),
    si: numeric(a["speed-index"]),
    ttfb: numeric(a["server-response-time"]),
  };
}

const ms = (v) => (v === null ? "n/a" : `${Math.round(v)} мс`);
const clsFmt = (v) => (v === null ? "n/a" : v.toFixed(3));

function printTable(rows) {
  const head = ["Маршрут", "Score", "LCP", "INP", "TBT", "FCP", "CLS", "SI"];
  const body = rows.map((r) => [
    r.route,
    r.metrics.performance === null ? "n/a" : String(r.metrics.performance),
    ms(r.metrics.lcp),
    r.metrics.inp === null ? "n/a" : ms(r.metrics.inp),
    ms(r.metrics.tbt),
    ms(r.metrics.fcp),
    clsFmt(r.metrics.cls),
    ms(r.metrics.si),
  ]);
  const widths = head.map((h, i) => Math.max(h.length, ...body.map((b) => b[i].length)));
  const line = (cells) => cells.map((c, i) => c.padEnd(widths[i])).join("  ");
  console.log("");
  console.log(line(head));
  console.log(widths.map((w) => "─".repeat(w)).join("  "));
  for (const row of body) console.log(line(row));
}

async function loadLauncher() {
  // chrome-launcher приходит транзитивно вместе с lighthouse (npm hoisted).
  try {
    return await import("chrome-launcher");
  } catch (err) {
    throw new Error(
      `Не найден chrome-launcher (зависимость lighthouse). Установите зависимости: npm ci\n${err instanceof Error ? err.message : err}`,
    );
  }
}

/**
 * Подключение к уже запущенному Chrome (его поднял chrome-launcher) через
 * puppeteer-core — нужен только для `--inp`, где Lighthouse работает через
 * user-flow (`startFlow`), а не через `lighthouse(url, flags)`.
 */
let puppeteerBrowser = null;
async function getBrowser(port) {
  if (puppeteerBrowser) return puppeteerBrowser;
  let puppeteer;
  try {
    puppeteer = (await import("puppeteer-core")).default;
  } catch (err) {
    throw new Error(`Не найден puppeteer-core (зависимость lighthouse): ${err instanceof Error ? err.message : err}`);
  }
  puppeteerBrowser = await puppeteer.connect({
    browserURL: `http://127.0.0.1:${port}`,
    defaultViewport: null,
  });
  return puppeteerBrowser;
}

/**
 * INP меряется только в timespan-режиме (аудит `interaction-to-next-paint`
 * поддерживает лишь `timespan`). Прогоняем навигацию, затем короткий timespan
 * с синтетическими доверенными вводами (клик, Tab, прокрутка) и берём
 * `numericValue` из последнего шага. Возвращает миллисекунды или null.
 */
async function measureInp(browser, url, preset) {
  let startFlow;
  try {
    ({ startFlow } = await import("lighthouse"));
  } catch (err) {
    throw new Error(`Не удалось загрузить lighthouse: ${err instanceof Error ? err.message : err}`);
  }
  const page = await browser.newPage();
  try {
    page.setDefaultTimeout(60000);
    const flow = await startFlow(page, {
      name: "inp",
      flags: {
        logLevel: "error",
        onlyCategories: ["performance"],
        disableFullPageScreenshot: true,
        maxWaitForLoad: 60000,
        emulatedUserAgent: true,
        formFactor: preset.settings.formFactor,
        screenEmulation: preset.settings.screenEmulation,
        throttling: preset.settings.throttling,
        // В timespan «simulate» не поддерживается — Lighthouse сам ставит devtools.
        throttlingMethod: "devtools",
      },
    });
    await flow.navigate(url);
    await flow.startTimespan();
    await page.mouse.click(6, 6);
    await page.keyboard.press("Tab");
    await page.evaluate(() => window.scrollBy(0, 400));
    await page.mouse.click(6, 6);
    await flow.endTimespan();
    const flowResult = await flow.createFlowResult();
    const timespanStep = flowResult.steps[flowResult.steps.length - 1];
    const audit = timespanStep?.lhr?.audits?.["interaction-to-next-paint"];
    const value = numeric(audit);
    return {
      inp: value,
      note: value === null
        ? (audit?.scoreDisplayMode ? `timespan: не измерено (${audit.scoreDisplayMode})` : "timespan: не измерено")
        : "timespan (синтетические клик/Tab/скролл)",
    };
  } finally {
    try { await page.close(); } catch { /* ignore */ }
  }
}

function chromeErrorMessage(err) {
  const text = err instanceof Error ? err.message : String(err);
  return [
    `Не удалось запустить Chrome для Lighthouse: ${text}`,
    "Что сделать:",
    "  • установите Google Chrome / Chromium и повторите запуск;",
    "  • либо укажите путь к браузеру: CHROME_PATH=C:/Program Files/Google/Chrome/Application/chrome.exe (Linux: /usr/bin/google-chrome);",
    "  • на сервере без графической оболочки Chrome должен уметь работать headless (флаг --headless=new уже передаётся).",
  ].join("\n");
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const preset = PRESETS[opts.preset];
  const urls = opts.routes.map((route) => ({
    route,
    url: toUrl(opts.base, route),
    slug: slugify(route),
  }));
  const outDir = path.isAbsolute(opts.out) ? opts.out : path.resolve(ROOT, opts.out);

  console.log(`У-386 · Lighthouse perf · профиль ${opts.preset} — ${preset.title}`);
  console.log(`Базовый адрес: ${opts.base}`);
  console.log(`Каталог отчётов: ${outDir}`);
  console.log(`Прогонов на маршрут: ${opts.runs}`);
  for (const item of urls) console.log(`  • ${item.route} → ${item.url}`);
  console.log(
    opts.inp
      ? "Метрики: Performance (0–100), LCP, INP, TBT, FCP, CLS, Speed Index. INP — из timespan-прогона с синтетическими клик/Tab/скролл (--inp)."
      : "Метрики: Performance (0–100), LCP, INP, TBT, FCP, CLS, Speed Index. INP в навигационном прогоне не измеряется (n/a) — добавьте --inp для timespan-прогона.",
  );

  if (opts.dry) {
    console.log("\n--dry: браузер не запускается, отчёты не пишутся.");
    return 0;
  }

  await mkdir(outDir, { recursive: true });
  const { launch } = await loadLauncher();
  let chrome;
  try {
    chrome = await launch({
      chromeFlags: ["--headless=new", "--hide-scrollbars", "--disable-gpu", "--no-first-run", "--no-default-browser-check"],
      logLevel: "silent",
    });
  } catch (err) {
    console.error(chromeErrorMessage(err));
    return 1;
  }

  let lighthouse;
  let generateReport;
  try {
    const mod = await import("lighthouse");
    lighthouse = mod.default;
    generateReport = mod.generateReport;
  } catch (err) {
    console.error(`Не удалось загрузить lighthouse: ${err instanceof Error ? err.message : err}`);
    try { await chrome.kill(); } catch { /* ignore */ }
    return 1;
  }

  const runStamp = stamp();
  const rows = [];
  let failures = 0;
  try {
    for (const item of urls) {
      let result;
      for (let attempt = 1; attempt <= opts.runs; attempt++) {
        const flags = {
          port: chrome.port,
          output: "json",
          logLevel: "error",
          onlyCategories: ["performance"],
          throttlingMethod: "simulate",
          disableFullPageScreenshot: true,
          maxWaitForLoad: 60000,
          emulatedUserAgent: true,
          formFactor: preset.settings.formFactor,
          screenEmulation: preset.settings.screenEmulation,
          throttling: preset.settings.throttling,
        };
        try {
          result = await lighthouse(item.url, flags);
        } catch (err) {
          failures++;
          console.error(`\n[${item.route}] прогон ${attempt}/${opts.runs} упал: ${err instanceof Error ? err.message : err}`);
          result = undefined;
        }
        if (opts.runs > 1 && attempt < opts.runs) await new Promise((r) => setTimeout(r, 2000));
      }
      if (!result?.lhr) continue;

      const lhr = result.lhr;
      const metrics = extractMetrics(lhr);
      if (opts.inp) {
        try {
          const browser = await getBrowser(chrome.port);
          const measured = await measureInp(browser, item.url, preset);
          metrics.inp = measured.inp;
          metrics.inpNote = measured.note;
          metrics.inpSource = measured.inp === null ? null : "timespan";
        } catch (err) {
          metrics.inpNote = `ошибка timespan-прогона: ${err instanceof Error ? err.message : err}`;
          console.error(`[${item.route}] INP не измерен: ${metrics.inpNote}`);
        }
      }
      const tag = [item.slug, opts.preset, opts.label, runStamp].filter(Boolean).join(".");
      const jsonPath = path.join(outDir, `${tag}.json`);
      await writeFile(jsonPath, JSON.stringify(lhr, null, 2), "utf8");
      if (opts.html && typeof generateReport === "function") {
        await writeFile(path.join(outDir, `${tag}.html`), generateReport(lhr, "html"), "utf8");
      }
      rows.push({
        route: item.route,
        url: item.url,
        preset: opts.preset,
        at: new Date().toISOString(),
        metrics,
        report: path.relative(ROOT, jsonPath).split(path.sep).join("/"),
        runtimeError: lhr.runtimeError?.message || null,
      });
      if (lhr.runtimeError) {
        console.error(`[${item.route}] runtimeError: ${lhr.runtimeError.message}`);
      }
    }
  } finally {
    if (puppeteerBrowser) {
      try { await puppeteerBrowser.disconnect(); } catch { /* ignore */ }
      puppeteerBrowser = null;
    }
    try { await chrome.kill(); } catch { /* ignore */ }
  }

  if (rows.length) {
    printTable(rows);
    const summaryPath = path.join(outDir, ["summary", opts.preset, opts.label, runStamp].filter(Boolean).join(".") + ".json");
    await writeFile(summaryPath, JSON.stringify({ base: opts.base, preset: opts.preset, at: new Date().toISOString(), rows }, null, 2), "utf8");
    console.log(`\nJSON-отчёты: ${path.relative(ROOT, outDir).split(path.sep).join("/")}/`);
    console.log(`Сводка: ${path.relative(ROOT, summaryPath).split(path.sep).join("/")}`);
  }
  if (failures || rows.length < urls.length) {
    console.error(`\nЧасть маршрутов не измерена: успешно ${rows.length} из ${urls.length}, ошибок ${failures}.`);
    return 1;
  }
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
