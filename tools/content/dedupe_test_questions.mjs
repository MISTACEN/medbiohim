#!/usr/bin/env node
// B-113 и класс «одна формулировка — две строки».
//
// В опубликованных тестах встречаются пары строк с ОДИНАКОВЫМ текстом,
// одинаковым media и одинаковым эталоном: импорт один и тот же вопрос завёл
// дважды (архив Части II + сборник, `local:*` + `histology-mbh:*`). Студент
// видит один и тот же вопрос два раза подряд, а «N вопросов» в карточке врёт.
//
// Ключ дедупликации строгий: text+media+answer. Вопросы, которые отличаются
// только картинкой (препараты, электронограммы), НЕ схлопываются — именно на
// них ломается наивное сравнение по тексту (206 строк / 2 уникальных текста).
//
//   node tools/content/dedupe_test_questions.mjs            # dry: что будет удалено
//   node tools/content/dedupe_test_questions.mjs --apply    # удалить лишние связи
//
// Скрипт правит только test_questions (связи), сами вопросы не удаляются.
// Перед применением пишет снимок удаляемых строк в .tmp/dedupe-snapshot.json.
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const APPLY = process.argv.includes("--apply");

const env = {};
for (const line of fs.readFileSync(path.resolve(process.cwd(), ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (!m) continue;
  let v = m[2];
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  env[m[1]] = v;
}
const cs = env.DB_URL.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
const client = new pg.Client({ connectionString: cs + (cs.includes("?") ? "&" : "?") + "sslmode=no-verify" });
await client.connect();

const norm = (t) => String(t || "")
  // Подстрочные индексы формул — значимые цифры: без них C₆H₄(CH₃)-OH и
  // C₆H₄(C₂H₅)-OH превращаются в один и тот же текст и «дедуп» съедает задание.
  .replace(/[\u2080-\u2089]/g, (ch) => String(ch.charCodeAt(0) - 0x2080))
  .toLowerCase().replace(/[^a-zа-яё0-9]+/g, "");
const keyOf = (q) => norm(q.text) + "|" + JSON.stringify(q.media || []) + "|" + String(q.answer || "") + "|" + JSON.stringify(q.options || []);

// Все опубликованные тесты с их вопросами.
const rows = (await client.query(`
  select tq.test_id, tq.question_id, tq.order_index, q.text, q.media, q.answer, q.options, q.explanation, q.source_key,
         t.title, t.is_published
    from test_questions tq
    join tests t on t.id = tq.test_id
    join questions q on q.id = tq.question_id
   where t.is_published
   order by tq.test_id, tq.order_index, tq.question_id
`)).rows;

const byTest = new Map();
for (const r of rows) {
  if (!byTest.has(r.test_id)) byTest.set(r.test_id, []);
  byTest.get(r.test_id).push(r);
}

// «Лучшая» строка остаётся: с разбором > с картинкой > без метки restored в тексте.
function score(q) {
  return (q.explanation && String(q.explanation).trim() ? 100 : 0)
    + (Array.isArray(q.media) && q.media.length ? 10 : 0)
    + (String(q.source_key || "").startsWith("local:") ? 0 : 1);
}

const plan = [];
for (const [testId, list] of byTest) {
  const groups = new Map();
  for (const q of list) {
    const k = keyOf(q);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(q);
  }
  for (const [k, items] of groups) {
    if (items.length < 2) continue;
    const sorted = [...items].sort((a, b) => score(b) - score(a));
    const keep = sorted[0];
    for (const drop of sorted.slice(1)) plan.push({ test_id: testId, title: list[0].title, keep: keep.source_key, drop: drop.source_key, question_id: drop.question_id });
  }
}

const byTestCount = new Map();
for (const p of plan) byTestCount.set(p.test_id, (byTestCount.get(p.test_id) || 0) + 1);
console.log("тестов с дублями:", byTestCount.size, "лишних связей:", plan.length);
for (const [testId, n] of [...byTestCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15)) {
  console.log(`  ${n.toString().padStart(3)}  ${byTest.get(testId)[0].title.slice(0, 60)}`);
}
console.log("\nпримеры (оставить → удалить):");
for (const p of plan.slice(0, 12)) console.log(`  ${p.keep}  →  ${p.drop}`);

if (!APPLY) {
  console.log("\ndry-run: ничего не записано. Добавь --apply.");
  await client.end();
  process.exit(0);
}

fs.mkdirSync(path.resolve(process.cwd(), ".tmp"), { recursive: true });
fs.writeFileSync(path.resolve(process.cwd(), ".tmp/dedupe-snapshot.json"), JSON.stringify(plan, null, 1), "utf8");
console.log("\nснимок удаляемых связей: .tmp/dedupe-snapshot.json");

await client.query("begin");
try {
  for (const p of plan) {
    await client.query("delete from test_questions where test_id = $1 and question_id = $2", [p.test_id, p.question_id]);
  }
  // Перенумеровать order_index без дыр в затронутых тестах.
  for (const testId of byTestCount.keys()) {
    const rest = (await client.query(
      "select question_id from test_questions where test_id = $1 order by order_index, question_id",
      [testId],
    )).rows;
    for (let i = 0; i < rest.length; i += 1) {
      await client.query("update test_questions set order_index = $1 where test_id = $2 and question_id = $3", [i, testId, rest[i].question_id]);
    }
  }
  await client.query("commit");
  console.log("применено: удалено", plan.length, "связей,", byTestCount.size, "тестов перенумерованы");
} catch (e) {
  await client.query("rollback");
  console.error("откат:", e.message);
  process.exitCode = 1;
}
await client.end();
