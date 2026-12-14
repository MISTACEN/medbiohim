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
