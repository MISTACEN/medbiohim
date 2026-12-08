#!/usr/bin/env node
/**
 * Покрытие: сколько заданий темы распознано в методичке и сколько из них есть на сайте.
 *
 * Нужен, чтобы отвечать на вопрос «что ещё не перенесено» числами, а не на глаз:
 * берёт результат `tools/chem/parse_book.py` (темы → задания) и банки порталов,
 * сверяет формулировки и печатает таблицу «тема → в книге → на сайте → не хватает».
 *
 *   node tools/chem/coverage.mjs                                  # последний разбор + все банки химии
 *   node tools/chem/coverage.mjs --tasks data/chemistry/book/dvGMU-part1-tasks.json
 *   node tools/chem/coverage.mjs --json
 *
 * Коды выхода: 0 — посчитано, 1 — нет файла разбора.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PORTALS = path.join(REPO, "public", "content", "portals");

/** Тема методички → банки сайта. Расширяйте по мере добавления банков. */
export const THEME_BANKS = {
  "1.1": ["mc-organic-part1-klassifikaciya-i-nomenklatura-or"],
  "1.2": ["mc-organic-part1-himicheskaya-svyaz-elektronnye-e"],
  "1.3": ["mc-organic-part1-enantiomeriya-diastereomeriya-st"],
  "1.4": ["mc-organic-part1-kislotnost-i-osnovnost-organiche"],
  "2.1": ["mc-chem3-2-1-metody-identifikacii-org"],
  "3.1": ["mc-chemistry-organic-part2-alkany-cikloalkany"],
  "3.2": ["mc-chem3-3-2-alkeny-alkiny-dieny"],
  "3.3": ["mc-chem3-3-3-monoyadernye-areny"],
  "3.4": ["mc-chem3-3-4-galogenproizvodnye-uglev"],
  "3.5": ["mc-chemistry-alcohols-phenols-ethers", "mc-chem-archive-l11"],
  "3.6": ["mc-chemistry-organic-part2-aminy", "mc-chem-archive-t-aminy-i-azokrasiteli"],
  "3.7": ["mc-chem-archive-t-aminy-i-azokrasiteli"],
  "3.8": ["mc-chemistry-organic-part2-aldegidy-ketony", "mc-chem-archive-l14"],
  "3.9": ["mc-chemistry-organic-part2-karbonovye-kisloty", "mc-chem-archive-l15"],
  "3.10": ["mc-chemistry-organic-part2-geterofunkcionalnye"],
  "3.11": ["mc-chemistry-organic-part2-geterocikly", "mc-chem-archive-t-geterotsikly"],
  "3.12": ["mc-chemistry-organic-part2-geterocikly", "mc-chem-archive-t-geterotsikly"],
  "3.13": ["mc-chem2-alkaloids", "mc-chem-archive-t-alkaloidy"],
};

const arg = (name, fallback = null) => {
  const withValue = process.argv.find((value) => value.startsWith(`--${name}=`));
  if (withValue) return withValue.slice(name.length + 3);
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] && !process.argv[index + 1].startsWith("--")
    ? process.argv[index + 1]
    : fallback;
};

const norm = (value) =>
  String(value ?? "")
    .replace(/-\s*\n\s*/g, "")
    .replace(/ё/gi, "е")
    .toLowerCase()
    .replace(/[^a-zа-я0-9]+/g, " ")
    .trim();

/** Пересечение значимых слов: OCR редко даёт дословное совпадение. */
export function similarity(a, b) {
  const words = (value) => new Set(norm(value).split(" ").filter((word) => word.length >= 5));
  const left = words(a);
  const right = words(b);
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / left.size;
}

function readBank(id) {
  const name = id.startsWith("mc-") ? id : `mc-${id}`;
  const file = path.join(PORTALS, `${name}.json`);
  if (!fs.existsSync(file)) return null;
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  return { id: name.replace(/^mc-/, ""), file: path.basename(file), questions: data.questions ?? [] };
}

function latestTasks() {
  const dir = arg("tasks") || path.join(REPO, "data", "chemistry", "book");
  if (!fs.existsSync(dir)) return null;
  if (fs.statSync(dir).isFile()) return dir;
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith("-tasks.json"))
    .map((name) => path.join(dir, name))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return files[0] ?? null;
}

export function buildCoverage(tasksFile) {
  const parsed = JSON.parse(fs.readFileSync(tasksFile, "utf8"));
  const rows = [];
  for (const theme of parsed.themes) {
    const banks = (THEME_BANKS[theme.code] ?? []).map(readBank).filter(Boolean);
    const siteQuestions = banks.flatMap((bank) => bank.questions.map((question) => String(question.text ?? "")));
    const matched = theme.items.filter((item) =>
      siteQuestions.some((text) => similarity(item.text, text) >= 0.7)
    );
    rows.push({
      code: theme.code,
      title: theme.title,
      inBook: theme.tasks,
      usable: theme.test,
      onSite: new Set(siteQuestions.map((text) => norm(text)).filter(Boolean)).size,
      matched: matched.length,
      missing: theme.items.length - matched.length,
      banks: banks.map((bank) => bank.id),
    });
  }
  return { tasksFile, rows };
}

function main() {
  const file = latestTasks();
  if (!file) {
    console.error("Нет разбора методички. Сначала: python3 tools/chem/parse_book.py --ocr <каталог>");
    return 1;
  }
  const { rows } = buildCoverage(file);
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ tasksFile: file, rows }, null, 1));
    return 0;
  }
  console.log(`разбор: ${path.relative(REPO, file)}\n`);
  console.log(`${"тема".padEnd(6)}${"название".padEnd(38)}${"распознано".padStart(12)}${"пригодных".padStart(11)}${"на сайте".padStart(10)}${"не хватает".padStart(12)}`);
  let totalBook = 0;
  let totalMissing = 0;
  for (const row of rows) {
    totalBook += row.inBook;
    totalMissing += row.missing;
    console.log(
      `${row.code.padEnd(6)}${row.title.slice(0, 36).padEnd(38)}${String(row.inBook).padStart(12)}` +
        `${String(row.usable).padStart(11)}${String(row.onSite).padStart(10)}${String(row.missing).padStart(12)}`
    );
  }
  console.log(`\nраспознано в методичке: ${totalBook} | не найдено на сайте: ${totalMissing}`);
  console.log("если распознано меньше, чем заданий на страницах — увеличьте качество OCR (--dpi 400, --psm 6) или разметьте вручную");
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  process.exit(main());
}
