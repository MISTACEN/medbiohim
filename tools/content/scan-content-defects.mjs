/**
 * Поиск классов дефектов в банках (B-279, У-073):
 *  A. одинаковый стем + одинаковые варианты, но разные «correct»
 *     (значит как минимум один ответ неверен);
 *  B. косметика слогов: «п- аминофенол» (пробел после дефиса), двойные
 *     пробелы, пробел перед запятой.
 * Только чтение, печатает кандидатов.
 */
import fs from 'node:fs';
import pg from 'pg';

const env = {};
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const conn = (env.DB_URL || '').replace(/([?&])sslmode=[^&]*/g, '$1').replace(/[?&]$/, '');
const db = new pg.Client({ connectionString: conn, ssl: { rejectUnauthorized: false } });
await db.connect();

const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").replace(/ё/g, "е").trim();

const rows = (await db.query(
  `select q.id, s.name subject, q.is_published, q.text, q.options::jsonb options
     from public.questions q left join public.subjects s on s.id=q.subject_id
    where q.archived_at is null and q.options is not null and jsonb_array_length(q.options::jsonb) > 0`)).rows;

// A. одинаковый стем и варианты, но разные correct.
const groups = new Map();
for (const row of rows) {
  const options = row.options || [];
  const labels = options.map((o) => norm(o?.label)).join("|");
  const correct = options.map((o, i) => (o?.correct ? i : -1)).filter((i) => i >= 0).join(",");
  if (!labels) continue;
  const key = norm(row.text) + "::" + labels;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push({ ...row, correct });
}
const conflicts = [...groups.values()].filter((list) => new Set(list.map((r) => r.correct)).size > 1);
console.log("A. одинаковый текст+варианты, разные верные:", conflicts.length);
for (const list of conflicts.slice(0, 10)) {
  console.log("  —", list[0].subject, "|", String(list[0].text).slice(0, 60));
  for (const r of list) console.log("     ", r.id.slice(0, 8), r.is_published ? "опубл" : "черновик", "| correct:", r.correct);
}

// B. косметика слогов.
const cosmetic = rows.filter((row) => (row.options || []).some((o) => /[а-яa-z]- [а-яa-z]| {2,}| [,.;]/.test(String(o?.label || ""))));
console.log("\nB. косметика в вариантах:", cosmetic.length);
for (const row of cosmetic.slice(0, 10)) {
  const bad = (row.options || []).map((o) => o?.label).filter((label) => /[а-яa-z]- [а-яa-z]| {2,}| [,.;]/.test(String(label || "")));
  console.log("  ", row.id.slice(0, 8), row.is_published ? "опубл" : "черновик", "|", bad.slice(0, 3).join(" ; ").slice(0, 120));
}
fs.writeFileSync("content-defects.json", JSON.stringify({ conflicts: conflicts.map((l) => l.map((r) => ({ id: r.id, correct: r.correct, published: r.is_published }))), cosmetic: cosmetic.map((r) => r.id) }, null, 2), "utf8");
await db.end();
