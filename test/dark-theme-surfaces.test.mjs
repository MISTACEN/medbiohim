import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

/**
 * B-172: выбранная карточка красилась светлым литералом (bg-indigo-50), а текст
 * идёт от темы (`var(--text)` = #E5E7EB в тёмной) — контраст 1.18:1, название
 * формата не читается. Поверхности выбора обязаны брать --primary-soft.
 *
 * Гейт узкий намеренно: `bg-white` как «бумага» в мини-примерах допустим, а
 * сплошной запрет светлых фонов — отдельная задача (в тренажёрах таких мест 34).
 */
const ROOT = path.resolve(import.meta.dirname, "..");
const DIR = path.join(ROOT, "src/components/settings");
const BANNED = /(?:^|[\s"`])(?:hover:)?bg-indigo-(?:50|100)(?![\w-])/;

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(full)));
    else if (/\.tsx$/.test(e.name) && !e.name.includes(".test.")) out.push(full);
  }
  return out;
}

test("в настройках поверхности выбора идут от темы, а не от светлого литерала", async () => {
  const offenders = [];
  for (const file of await walk(DIR)) {
    const src = await readFile(file, "utf8");
    for (const [i, line] of src.split("\n").entries()) {
      if (!/className=/.test(line)) continue;
      if (BANNED.test(line)) offenders.push(`${path.relative(ROOT, file)}:${i + 1}`);
    }
  }
  assert.deepEqual(offenders, [], `светлый фон в интерактиве настроек:\n${offenders.join("\n")}`);
});

test("карточка формата тестов использует класс темы", async () => {
  const src = await readFile(path.join(ROOT, "src/components/settings/TestLayoutCard.tsx"), "utf8");
  assert.match(src, /layout-option/, "ожидался класс .layout-option");
  assert.doesNotMatch(src, /bg-indigo-50/, "литерал bg-indigo-50 вернёт B-172");
  const css = await readFile(path.join(ROOT, "src/app/globals.css"), "utf8");
  assert.match(css, /\.layout-option\[data-active="true"\]\s*\{[^}]*background:\s*var\(--primary-soft\)/,
    "активное состояние должно брать --primary-soft");
});
