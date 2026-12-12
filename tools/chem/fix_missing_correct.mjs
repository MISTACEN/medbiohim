#!/usr/bin/env node
/**
 * Проставляет `correct: true` там, где в вариантах нет верного.
 *
 * Проблема: при импорте методички часть mcq-вопросов получила текст эталона
 * в поле `answer`, но флаг `correct` у вариантов не выставился. Вопрос показан,
 * но верного варианта в нём нет — студент не может ответить правильно.
 *
 * Скрипт берёт `answer`, ищет совпадающий вариант и помечает его верным
 * (остальным явно ставит `false`). Если совпадения нет — вопрос попадает
 * в отчёт, скрипт его не трогает.
 *
 * Запуск:
 *   node tools/chem/fix_missing_correct.mjs              # сухой прогон, только список
 *   node tools/chem/fix_missing_correct.mjs --apply      # запись, с резервной копией
 *
 * Код возврата: 0 — всё сошлось, 1 — есть вопросы без совпадения, 2 — нет базы.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const APPLY = process.argv.includes("--apply");
const STAMP = new Date().toISOString().replace(/[:.]/g, "-");
const BACKUP = path.join(REPO, ".tmp", `missing-correct-${STAMP}.json`);
const SOURCE_LIKE = "dvgmu-2016-p1-%";

const SUB = "₀₁₂₃₄₅₆₇₈₉";
const CYR = { А: "A", В: "B", С: "C", Е: "E", Н: "H", К: "K", М: "M", О: "O", Р: "P", Т: "T", Х: "X" };
export function normalize(value) {
  return String(value ?? "")
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (d) => String(SUB.indexOf(d)))
    .replace(/[АВСЕНКМОРТХ]/g, (c) => CYR[c] ?? c)
    .toLowerCase()
    .replace(/<\/?sub>/g, "")
    .replace(/[«»"'`]/g, "")
    .replace(/[\s\u00a0–—]/g, "")
    .replace(/[‐‑]/g, "-");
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

const client = new pg.Client({ connectionString: cs });
await client.connect();

const rows = (await client.query(
  `select id::text, source_key, text, answer, options from public.questions
    where source_key like $1 and type = 'mcq'
      and coalesce(answer,'') !~ '^[1-9][0-9]+$' -- «213» — ряд, эталон в answer
      and not exists (
        select 1 from jsonb_array_elements(coalesce(options,'[]'::jsonb)) e
        where (e->>'correct')::boolean is true)
    order by source_key`,
  [SOURCE_LIKE],
)).rows;

const plan = [];
const failed = [];
for (const row of rows) {
  const options = Array.isArray(row.options) ? row.options : [];
  const target = normalize(row.answer);
  let index = options.findIndex((option) => normalize(option.label) === target);
  if (index < 0) {
    // мягкий поиск: совпадение по вложению строки
    const candidates = options
      .map((option, i) => ({ i, n: normalize(option.label) }))
      .filter(({ n }) => n && target && (n.includes(target) || target.includes(n)));
    if (candidates.length === 1) index = candidates[0].i;
  }
  if (index < 0) {
    failed.push({ source_key: row.source_key, answer: row.answer, options: options.map((o) => o.label) });
    continue;
  }
  const fixed = options.map((option, i) => ({ ...option, correct: i === index }));
  plan.push({ id: row.id, source_key: row.source_key, before: options, after: fixed, label: options[index].label });
}

console.log(`вопросов без верного варианта: ${rows.length}`);
console.log(`можно исправить: ${plan.length}, без совпадения: ${failed.length}`);
for (const item of plan.slice(0, 12)) console.log(`  ${item.source_key}: верный → «${item.label}»`);
if (plan.length > 12) console.log(`  … ещё ${plan.length - 12}`);
for (const item of failed) console.log(`  ! ${item.source_key}: ответ «${item.answer}» не найден среди: ${item.options.join(" / ").slice(0, 120)}`);

if (!APPLY) {
  console.log("\nсухой прогон: ничего не записано (--apply чтобы применить)");
  await client.end();
  process.exit(failed.length ? 1 : 0);
}

await client.query("begin");
try {
  for (const item of plan) {
    await client.query(
      `update public.questions set options = $1::jsonb,
         answer = coalesce(nullif(answer, ''), $2)
       where id = $3::uuid`,
      [JSON.stringify(item.after), item.label, item.id],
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

const left = (await client.query(
  `select count(*)::int n from public.questions
    where source_key like $1 and type = 'mcq'
      and coalesce(answer,'') !~ '^[1-9][0-9]+$'
      and not exists (select 1 from jsonb_array_elements(coalesce(options,'[]'::jsonb)) e
                      where (e->>'correct')::boolean is true)`,
  [SOURCE_LIKE],
)).rows[0];
console.log("осталось без верного варианта:", left.n);
await client.end();
process.exit(failed.length ? 1 : 0);
