/**
 * B-272: снять с публикации вопросы с бессмысленными вариантами.
 *
 * В четырёх заданиях про агглютиногены групп крови вариант потерял букву и
 * остался «(» / «((» — ответить по тексту невозможно, а угадывание сделает
 * хуже (реестр: нужен источник кафедры). Пока источник не пришёл, задание
 * не показываем студенту; строки остаются в базе как черновики.
 *
 * Запуск: node _hide_broken_greek.mjs [--apply]
 */
import fs from 'node:fs';
import pg from 'pg';

const apply = process.argv.includes('--apply');
const env = {};
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const conn = (env.DB_URL || '').replace(/([?&])sslmode=[^&]*/g, '$1').replace(/[?&]$/, '');
const db = new pg.Client({ connectionString: conn, ssl: { rejectUnauthorized: false } });
await db.connect();

const S = '6957e370-029e-4a9d-a6d2-fedf645328a9';
const rows = (await db.query(
  `select id, left(text, 70) text, is_published, options::jsonb options
     from public.questions
    where subject_id = $1 and is_published and options::text ~ '"[()\\[\\]]+"'`, [S])).rows;

const targets = rows.filter((row) => (row.options || []).some((option) => /^[()[\]{}]+$/.test(String(option?.label || "").trim())));
console.log('к снятию с публикации:', targets.length);
for (const row of targets) console.log(' ', row.id.slice(0, 8), '|', row.text, '|', row.options.map((o) => o.label).join(' · '));

if (!apply) { console.log('\nсухой прогон'); await db.end(); process.exit(0); }

for (const row of targets) await db.query('update public.questions set is_published=false where id=$1', [row.id]);
const left = (await db.query(
  `select count(*)::int n from public.questions where subject_id=$1 and is_published and options::text ~ '"[()\\[\\]]+"'`, [S])).rows[0].n;
console.log('после записи — опубликованных со «скобкой»:', left);
await db.end();
