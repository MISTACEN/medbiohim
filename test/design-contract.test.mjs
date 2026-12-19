import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Контракт оформления (начат 14.12): три радиуса и одна типографика заголовков.
 *
 * Почему тест, а не договорённость: «сырое» оформление набиралось ровно так —
 * каждый экран приносил свой радиус (8/12/16) и свой заголовок (14/16/18 px с
 * разным весом). 591 вхождение пришлось вычищать разом; без гейта это вернётся.
 *
 * Правила:
 *  - радиус: карточка `rounded-2xl`, контрол `rounded-xl`, чип/аватар `rounded-full`;
 *    `rounded-sm|md|lg|3xl` запрещены;
 *  - сырая палитра Tailwind (`text-slate-*`, `bg-indigo-*`…) в переведённых
 *    разделах — только с храповиком: счёт не растёт, а снижается по мере переноса
 *    на токены темы (`var(--text)`, `var(--muted)`, `var(--primary)`…).
 */
const ROOT = process.cwd();
const SRC = join(ROOT, "src");

/** Все .tsx/.ts под src, кроме тестов. */
function sourceFiles(dir = SRC) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stats = statSync(path);
    if (stats.isDirectory()) {
      if (entry === "__tests__" || entry === "node_modules") continue;
      out.push(...sourceFiles(path));
    } else if (/\.(tsx|ts)$/.test(entry) && !/\.test\./.test(entry)) {
      out.push(path);
    }
  }
  return out;
}

test("радиусы: только 2xl (карточка), xl (контрол), full (чип)", () => {
  const banned = /\brounded-(sm|md|lg|3xl)\b/g;
  const offenders = [];
  for (const file of sourceFiles()) {
    const text = readFileSync(file, "utf8");
    const hits = text.match(banned);
    if (hits) offenders.push(`${file.replace(ROOT, "").replace(/\\/g, "/")}: ${hits.join(", ")}`);
  }
  assert.deepEqual(offenders, [], `запрещённые радиусы: ${offenders.slice(0, 5).join("; ")}`);
});

test("сырая палитра в переведённых разделах не растёт (храповик)", () => {
  // Переведённые на токены разделы. Счёт фиксируется по факту: цель — снижать.
  const scopes = [
    "src/components/home",
    "src/components/tests-hub",
    "src/components/questions",
    "src/components/test-prep",
    "src/components/layout",
    "src/components/subjects",
  ];
  const pattern = /\b(?:bg|text|border|from|to|ring)-(?:slate|indigo|blue|emerald|amber|rose|red|green|gray|zinc|violet|purple|teal|orange|pink)-[0-9]{2,3}\b/g;
  const budget = 320; // на 14.12 после первой волны: 308
  let count = 0;
  const worst = [];
  for (const scope of scopes) {
    const dir = join(ROOT, scope);
    for (const file of sourceFiles(dir)) {
      const hits = readFileSync(file, "utf8").match(pattern) || [];
      if (hits.length) worst.push([file.replace(ROOT, "").replace(/\\/g, "/"), hits.length]);
      count += hits.length;
    }
  }
  worst.sort((a, b) => b[1] - a[1]);
  assert.ok(
    count <= budget,
    `сырых цветов ${count} при бюджете ${budget}. Больше всего: ${worst.slice(0, 3).map(([f, n]) => `${f} (${n})`).join(", ")}`,
  );
});

test("заголовки блоков идут через .section-title", () => {
  const widgets = readFileSync(join(SRC, "components/home/HomeWidgets.tsx"), "utf8");
  assert.match(widgets, /className="section-title/);
  const hero = readFileSync(join(SRC, "components/tests-hub/catalog/TestsPageHero.tsx"), "utf8");
  assert.match(hero, /className="page-title/);
});

/* ── У-172: хардкод-палитра во всём src — храповик ───────────────────────
   Тест выше считает только 6 переведённых подкаталогов (312/320). Здесь —
   весь src (src/app, src/components, src/lib, src/modules…): новый
   `bg-blue-500`, `#fff` или `rgba(...)` где угодно валит тест. Счёт снят по
   факту 20.12.2026, цель — снижать, расти нельзя. Комментарии тоже
   считаются — консервативно. Те же два шаблона включает ESLint
   (eslint.config.mjs: medbiohim/no-raw-palette-class и no-color-literal,
   уровень warn — чтобы старый код не ломал `npm run lint`). */
const HARDCODED_PALETTE = {
  classes: {
    label: "сырые классы палитры Tailwind",
    re: /(?<![\w-])(?:hover:|focus:|active:|focus-visible:|group-hover:|dark:)?(?:bg|text|border(?:-[trblxy])?|from|via|to|ring(?:-offset)?|fill|stroke|decoration|outline|divide|placeholder|accent|caret)-(?:slate|indigo|blue|emerald|amber|rose|red|green|gray|grey|zinc|violet|purple|teal|orange|pink|sky|cyan|lime|yellow|fuchsia|neutral|stone)-(?:50|[1-9]00)(?:\/[0-9]+)?(?![\w-])/g,
    baseline: 4076,
  },
  hex: {
    label: "hex-литералы",
    re: /(?<![\w-])#[0-9a-fA-F]{3,8}(?![\w-])/g,
    baseline: 276,
  },
  cssFns: {
    label: "rgb()/hsl()-литералы",
    re: /(?<![\w-])(?:rgba?|hsla?)\s*\(/g,
    baseline: 40,
  },
};

test("хардкод-палитра во всём src не растёт (У-172)", () => {
  const totals = {};
  const worst = {};
  for (const key of Object.keys(HARDCODED_PALETTE)) {
    totals[key] = 0;
    worst[key] = [];
  }
  for (const file of sourceFiles()) {
    const text = readFileSync(file, "utf8");
    for (const [key, { re }] of Object.entries(HARDCODED_PALETTE)) {
      const hits = text.match(re);
      if (!hits) continue;
      totals[key] += hits.length;
      worst[key].push([file.replace(ROOT, "").replace(/\\/g, "/"), hits.length]);
    }
  }
  const failures = [];
  for (const [key, { label, baseline }] of Object.entries(HARDCODED_PALETTE)) {
    if (totals[key] <= baseline) continue;
    worst[key].sort((a, b) => b[1] - a[1]);
    const top = worst[key].slice(0, 3).map(([f, n]) => `${f} (${n})`).join(", ");
    failures.push(`${label}: ${totals[key]} при baseline ${baseline} (+${totals[key] - baseline}); больше всего: ${top}`);
  }
  assert.deepEqual(
    failures,
    [],
    `хардкод-палитра выросла — переведите на токены темы (text-[var(--text)], bg-[var(--card)], --primary-soft, --status-*-bg) или обоснуйте причину:\n${failures.join("\n")}`,
  );
});
