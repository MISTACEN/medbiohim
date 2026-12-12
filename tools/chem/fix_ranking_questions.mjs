#!/usr/bin/env node
/**
 * Починка заданий «укажите ряд возрастания».
 *
 * В книге такие задания дают три вещества (1, 2, 3), а ответ — порядок, например
 * «213». На сайте они попали как обычный выбор варианта, где вариантами были сами
 * вещества, а верного варианта не было вовсе — ответить правильно нельзя.
 * Вдобавок у соседних заданий варианты оказались одинаковыми (21-й набор у всех).
 *
 * Скрипт берёт вещества из оцифрованной методички (`docs/methodichki`), номер
 * ответа — из таблицы «ОТВЕТЫ», и делает вопрос решаемым без нового типа:
 *   текст  = формулировка + список «1) … 2) … 3) …»;
 *   выбор  = шесть перестановок («1 → 2 → 3», «1 → 3 → 2», …);
 *   ответ  = перестановка из ключа.
 *
 * Запуск:
 *   node tools/chem/fix_ranking_questions.mjs            # сухой прогон
 *   node tools/chem/fix_ranking_questions.mjs --apply    # запись + резервная копия
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const BOOK = path.join(REPO, "docs", "methodichki", "metodichka-1-zadaniya");
const APPLY = process.argv.includes("--apply");
const STAMP = new Date().toISOString().replace(/[:.]/g, "-");
const BACKUP = path.join(REPO, ".tmp", `ranking-${STAMP}.json`);

const THEME_FILES = {
  "1.1": "tema-1-1.md", "1.2": "tema-1-2.md", "1.3": "tema-1-3.md", "1.4": "tema-1-4.md",
  "2.1": "razdel-2-metody-analiza.md",
  ...Object.fromEntries([...Array(13)].map((_, i) => [`3.${i + 1}`, `tema-3-${i + 1}.md`])),
};

function parseBook(file) {
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  const out = new Map();
  let cur = null;
  for (const line of lines) {
    const single = line.match(/^\*\*(\d+)\.\*\*\s*(.*)$/);
    const pair = line.match(/^\*\*(\d+)-(\d+)\.\s*(.*?)\*\*\s*$/);
    if (single || pair) {
      cur = { num: Number((single ?? pair)[1]), text: (single ? single[2] : pair[3]).trim(), options: [] };
      out.set(cur.num, cur);
      continue;
    }
    if (!cur) continue;
    if (/^#{2,4}\s/.test(line)) { cur = null; continue; }
    // варианты в книге набраны и как «1) …», и как «1. …»
    const option = line.match(/^(\d)[).]\s*(.+)$/);
    if (option) cur.options.push(option[2].trim());
  }
  return out;
}

function loadKeys() {
  const md = fs.readFileSync(path.join(BOOK, "otvety.md"), "utf8");
  const marks = [...md.matchAll(/^###\s+Тема\s+([\d.]+)\./gm)].map((m) => ({ theme: m[1], at: m.index }));
  const keys = {};
  for (let i = 0; i < marks.length; i += 1) {
    const block = md.slice(marks[i].at, i + 1 < marks.length ? marks[i + 1].at : md.length);
    const map = {};
    for (const line of block.split(/\r?\n/)) {
      if (!line.startsWith("|")) continue;
      const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
      for (let j = 0; j + 1 < cells.length; j += 2) {
        if (/^\d+$/.test(cells[j]) && cells[j + 1]) map[Number(cells[j])] = cells[j + 1];
      }
    }
    keys[marks[i].theme] = map;
  }
  return keys;
}

function connectionString() {
  const file = path.join(REPO, ".env.local");
  if (!fs.existsSync(file)) return null;
  const env = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let value = m[2];
    if (/^["'].*["']$/.test(value)) value = value.slice(1, -1);
    env[m[1]] = value;
  }
  if (!env.DB_URL) return null;
  const base = env.DB_URL.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
  return base + (base.includes("?") ? "&" : "?") + "sslmode=no-verify";
}

const cs = connectionString();
if (!cs) {
  console.error("нет .env.local с DB_URL");
  process.exit(2);
}

const keys = loadKeys();
const client = new pg.Client({ connectionString: cs });
await client.connect();

const rows = (await client.query(
  `select id::text, source_key, text, answer, options from public.questions
    where source_key like 'dvgmu-2016-p1-%' and type = 'mcq'
    order by source_key`,
)).rows;

/**
 * Где ключ книги расходится с химией: порядок проверен по pKa/pKb, в базе ставим верный.
 *  1.4:25 фенол < п-нитрофенол < пикриновая (в ключе 123 — пикриновая в конце);
 *  3.10:32 п-толуиловая < бензойная < салициловая (в ключе 213).
 */
const KEY_OVERRIDES = {
  "dvgmu-2016-p1-1.4:25": "132",
  "dvgmu-2016-p1-3.10:32": "312",
};

const plan = [];
const skipped = [];
const planOverridden = [];
for (const row of rows) {
  const [prefix, numRaw] = row.source_key.split(":");
  const theme = prefix.replace("dvgmu-2016-p1-", "");
  const num = Number(numRaw);
  const key = KEY_OVERRIDES[row.source_key] ?? keys[theme]?.[num];
  const file = THEME_FILES[theme];
  if (!file) { skipped.push({ source_key: row.source_key, why: "нет файла темы" }); continue; }
  const task = parseBook(path.join(BOOK, file)).get(num);
  if (!task) { skipped.push({ source_key: row.source_key, why: "нет задания в книге" }); continue; }
  if (task.options.length !== 3) { skipped.push({ source_key: row.source_key, why: `в книге ${task.options.length} вариантов` }); continue; }
  if (!/^[123]{3}$/.test(String(key ?? ""))) { skipped.push({ source_key: row.source_key, why: `ключ «${key}» не порядок` }); continue; }
  if (KEY_OVERRIDES[row.source_key]) planOverridden.push(row.source_key);

  // Книжная форма: варианты — сами вещества, эталон — ряд цифр.
  // Ответ считается по порядку (ветка `medbiohim_grade_order`).
  const options = task.options.map((label, index) => ({ key: String(index + 1), label }));
  const currentLabels = (Array.isArray(row.options) ? row.options : []).map((option) => String(option.label ?? ""));
  const alreadyBook =
    String(row.answer ?? "").trim() === String(key) &&
    currentLabels.length === options.length &&
    currentLabels.every((label, index) => label === options[index].label);
  if (alreadyBook) { skipped.push({ source_key: row.source_key, why: "уже в книжной форме" }); continue; }
  plan.push({ id: row.id, source_key: row.source_key, before: { text: row.text, options: row.options, answer: row.answer },
    after: { text: task.text, options, answer: String(key) } });
}

console.log(`вопросов в методичке 1: ${rows.length}`);
console.log(`сделать настоящий порядок: ${plan.length}, пропустить: ${skipped.length}`);
for (const item of plan.slice(0, 40)) {
  console.log(`  ${item.source_key}: ответ ${item.after.answer}`);
  console.log(`     ${item.after.text.replace(/\n/g, " | ")}`);
}
if (plan.length > 40) console.log(`  … ещё ${plan.length - 40}`);
if (planOverridden.length) console.log(`  ключ книги поправлен по химии: ${planOverridden.join(", ")}`);
for (const item of skipped) console.log(`  - ${item.source_key}: ${item.why}`);

if (!APPLY) {
  console.log("\nсухой прогон: ничего не записано (--apply чтобы применить)");
  await client.end();
  process.exit(0);
}

await client.query("begin");
try {
  for (const item of plan) {
    await client.query(
      `update public.questions set text = $1, options = $2::jsonb, answer = $3 where id = $4::uuid`,
      [item.after.text, JSON.stringify(item.after.options), item.after.answer, item.id],
    );
  }
  await client.query("commit");
} catch (error) {
  await client.query("rollback");
  console.error("откат:", error.message);
  await client.end();
  process.exit(1);
}

fs.mkdirSync(path.dirname(BACKUP), { recursive: true });
fs.writeFileSync(BACKUP, JSON.stringify({ stamp: STAMP, updated: plan }, null, 1));
console.log(`\nобновлено вопросов: ${plan.length}`);
console.log("резервная копия:", path.relative(REPO, BACKUP));

// Ряды сюда не входят: у них эталон в `answer` («213»), а не флаг варианта.
const left = (await client.query(
  `select count(*)::int n from public.questions
    where source_key like 'dvgmu-2016-p1-%' and type = 'mcq'
      and coalesce(answer,'') !~ '^[1-9][0-9]+$'
      and not exists (select 1 from jsonb_array_elements(coalesce(options,'[]'::jsonb)) e
                      where (e->>'correct')::boolean is true)`,
)).rows[0];
console.log("осталось без верного варианта:", left.n);
await client.end();
