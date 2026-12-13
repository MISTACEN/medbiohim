/**
 * Починка «эталон без флага»: у 223 опубликованных закрытых вопросов верный
 * ответ лежит в `questions.answer` (текстом), но у вариантов не выставлен
 * `correct` — подсветка верного варианта не работает, а сравнение с ключом
 * буквы («Г») вообще не сходится с подписью варианта.
 *
 * Правило: если вариант совпал с `answer` (нормализация: регистр, пробелы,
 * ё→е) ровно один — ставим ему `correct: true`. Если не совпал ни один или
 * совпали несколько — НЕ трогаем и печатаем в отчёт: угадывание запрещено.
 *
 * Запуск: node tools/content/fix-answer-flags.mjs [--apply]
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

const norm = (value) => String(value ?? "")
  .replace(/ё/g, "е")
  .replace(/[«»"'`]/g, "")
  .replace(/\s+/g, " ")
  .trim()
  .toLowerCase();

const rows = (await db.query(
  `select id, left(text, 60) text, answer, options::jsonb options
     from public.questions
    where is_published and archived_at is null and type = 'mcq'
      and answer is not null and btrim(answer) <> ''
      and options is not null and jsonb_array_length(options::jsonb) > 0
      and not exists (select 1 from jsonb_array_elements(options::jsonb) e where (e->>'correct')::boolean is true)`)).rows;
console.log('кандидатов:', rows.length);

const plan = [], skipped = [];
for (const row of rows) {
  const answer = norm(row.answer);
  const hits = row.options
    .map((option, index) => ({ index, label: norm(option?.label) }))
    .filter((option) => option.label === answer);
  if (hits.length !== 1) { skipped.push({ id: row.id, text: row.text, answer: row.answer, hits: hits.length }); continue; }
  const next = row.options.map((option, index) => ({ ...option, correct: index === hits[0].index }));
  plan.push({ id: row.id, options: next, label: row.options[hits[0].index].label });
}

console.log(`совпал ровно один вариант: ${plan.length} | не совпал/неоднозначно: ${skipped.length}`);
for (const item of plan.slice(0, 8)) console.log('  +', item.id.slice(0, 8), '→', item.label);
console.log('  …');
for (const item of skipped.slice(0, 8)) console.log('  !', item.id.slice(0, 8), '| ответ:', String(item.answer).slice(0, 40), '| совпадений:', item.hits, '|', item.text.slice(0, 40));

if (!apply) { console.log('\nсухой прогон'); await db.end(); process.exit(0); }

for (const item of plan) await db.query('update public.questions set options=$2::jsonb where id=$1', [item.id, JSON.stringify(item.options)]);
const left = (await db.query(
  `select count(*)::int n from public.questions
    where is_published and archived_at is null and type='mcq' and answer is not null and btrim(answer) <> ''
      and options is not null and jsonb_array_length(options::jsonb) > 0
      and not exists (select 1 from jsonb_array_elements(options::jsonb) e where (e->>'correct')::boolean is true)`)).rows[0].n;
console.log(`\nзаписано: ${plan.length} | осталось без флага при наличии answer: ${left}`);
await db.end();
