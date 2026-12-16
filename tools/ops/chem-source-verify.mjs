/**
 * Сверка перенесённых вопросов с оригинальными страницами сборников
 * (пак 7, стр. 48). Скрипт-отчёт, ничего не пишет в БД и не ходит в сеть.
 *
 * Сравнивает банк, перенесённый на сайт (`data/chemistry/part1-collection-2026-11.json`),
 * с оцифрованным оригиналом методички (`data/chemistry/methodichka-2026-12-14.json`):
 * текст задания, варианты, ключ ответа. Логика — в модуле
 * `src/lib/chemistry/source-check.ts` (он же покрыт vitest-тестами).
 *
 * Запуск из корня репо:
 *   node tools/ops/chem-source-verify.mjs
 *   node tools/ops/chem-source-verify.mjs --json tools/ops/out/chem-source-verify.json
 *   node tools/ops/chem-source-verify.mjs --strict   # код возврата 1 при расхождениях
 *   node tools/ops/chem-source-verify.mjs --limit 20 # сколько примеров печатать
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const load = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const transferredFile = option("--site", "data/chemistry/part1-collection-2026-11.json");
const sourceFile = option("--source", "data/chemistry/methodichka-2026-12-14.json");
const limit = Number(option("--limit", "15")) || 15;

const { formatSummary, verifyBankAgainstSource } = await load("src/lib/chemistry/source-check.ts");

const site = JSON.parse(await readFile(path.join(ROOT, transferredFile), "utf8"));
const sourceRaw = JSON.parse(await readFile(path.join(ROOT, sourceFile), "utf8"));

if (!Array.isArray(site?.themes)) {
  console.error(`Нет списка themes в ${transferredFile}`);
  process.exit(2);
}
if (!Array.isArray(sourceRaw)) {
  console.error(`Ожидался массив записей оригинала в ${sourceFile}`);
  process.exit(2);
}

const transferred = site.themes.flatMap((theme) =>
  (theme.questions ?? []).map((question) => ({
    theme: theme.id ?? question.theme ?? "",
    number: question.number,
    stem: question.stem ?? "",
    options: question.options ?? [],
    answer: question.answer ?? question.answerRaw ?? "",
    answerRaw: question.answerRaw ?? "",
  })),
);

const source = sourceRaw.map((entry) => ({
  topic: entry.topic ?? "",
  numbers: entry.nums ?? entry.numbers ?? [],
  text: entry.text ?? entry.stem ?? "",
  options: entry.options ?? [],
  answer: entry.answer ?? "",
}));

// Блоки «Установите соответствие» лежат отдельным файлом и в оцифровку тем не
// входят: собираем из них такие же записи оригинала (текст — как на сайте,
// чтобы сравнение шло по существу, а не по разметке).
const matchingFiles = [
  "data/chemistry/matching-2026-12-11.json",
  "data/chemistry/matching-part2-2026-12-11.json",
];
let matchingBlocks = 0;
for (const rel of matchingFiles) {
  try {
    const blocks = JSON.parse(await readFile(path.join(ROOT, rel), "utf8"));
    if (!Array.isArray(blocks)) continue;
    for (const block of blocks) {
      const left = (block.left ?? []).map((item) => String(item));
      const right = (block.right ?? []).map((item) => String(item));
      if (!left.length || !right.length) continue;
      const from = Number(block.num);
      const to = Number(block.num_to ?? block.num);
      const numbers = [];
      if (Number.isFinite(from) && Number.isFinite(to) && to >= from && to - from <= 10) {
        for (let n = from; n <= to; n += 1) numbers.push(String(n));
      } else if (block.num != null) {
        numbers.push(String(block.num));
      }
      source.push({
        topic: `Тема ${block.theme}`,
        numbers,
        text: `Установите соответствие. ${left.join("; ")}. ${right.join("; ")}`,
        options: [],
        answer: "",
      });
      matchingBlocks += 1;
    }
  } catch {
    // файла нет — сверяем по тому, что есть
  }
}

const summary = verifyBankAgainstSource(transferred, source);

console.log("Сверка перенесённых вопросов с оригиналом методички");
console.log(`  сайт:      ${transferredFile} (${transferred.length} вопросов)`);
console.log(`  оригинал:  ${sourceFile} (${sourceRaw.length} записей) + блоков соответствий: ${matchingBlocks}`);
console.log("");
console.log(formatSummary(summary));
console.log("");

// Разбивка по темам: видно, где именно перенос расходится с оригиналом.
const byTopic = new Map();
for (const problem of summary.problems) {
  const bucket = byTopic.get(problem.topic) ?? { problems: 0, kinds: {} };
  bucket.problems += 1;
  bucket.kinds[problem.status] = (bucket.kinds[problem.status] ?? 0) + 1;
  byTopic.set(problem.topic, bucket);
}
if (byTopic.size) {
  console.log("Темы с расхождениями:");
  for (const topic of [...byTopic.keys()].sort((a, b) => a.localeCompare(b, "ru"))) {
    const bucket = byTopic.get(topic);
    const kinds = Object.entries(bucket.kinds)
      .map(([kind, count]) => `${kind}×${count}`)
      .join(", ");
    console.log(`  тема ${topic}: ${bucket.problems} (${kinds})`);
  }
  console.log("");
}

if (summary.problems.length) {
  console.log(`Первые ${Math.min(limit, summary.problems.length)} расхождений:`);
  for (const problem of summary.problems.slice(0, limit)) {
    console.log(`  [${problem.status}] ${problem.topic} №${problem.number}`);
    if (problem.sourcePreview) console.log(`    оригинал:   ${problem.sourcePreview}`);
    if (problem.transferredPreview) console.log(`    на сайте:   ${problem.transferredPreview}`);
    for (const difference of problem.differences) console.log(`    → ${difference}`);
  }
  console.log("");
}

const jsonPath = option("--json", "");
if (jsonPath) {
  const out = path.resolve(ROOT, jsonPath);
  await mkdir(path.dirname(out), { recursive: true });
  const payload = {
    generatedAt: new Date().toISOString(),
    site: transferredFile,
    source: sourceFile,
    summary,
    // Для отчёта полезен и «сырой» перечень для ручной сверки.
    sample: summary.problems.slice(0, 50).map((problem) => ({
      topic: problem.topic,
      number: problem.number,
      status: problem.status,
      similarity: problem.similarity,
      differences: problem.differences,
    })),
  };
  await writeFile(out, JSON.stringify(payload, null, 2), "utf8");
  console.log(`JSON-отчёт: ${path.relative(ROOT, out)}`);
}

const hasProblems = summary.problems.length > 0 || summary.sourceOnlyCount > 0;
if (flag("--strict") && hasProblems) process.exit(1);
process.exit(0);
