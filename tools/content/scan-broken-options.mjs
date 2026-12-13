/**
 * Инвентарь сломанных вариантов по всем предметам (B-272, B-273, B-279).
 *
 * Ищем то, на что студент физически не может ответить:
 *  - вариант из 1–2 символов без смысла («(», «((», «0»);
 *  - обрезанная единица/слово («…г/», «количеств …»);
 *  - склейка заголовка или markdown-мусор в варианте.
 * Только чтение: печатаем список, решения — отдельным проходом.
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

const rows = (await db.query(
  `select q.id, s.name subject, q.is_published, q.type, left(q.text, 70) text, q.options::jsonb options
     from public.questions q left join public.subjects s on s.id = q.subject_id
    where q.options is not null and jsonb_array_length(q.options::jsonb) > 0
      and (q.archived_at is null)`, [])).rows;

const broken = [];
for (const row of rows) {
  const options = Array.isArray(row.options) ? row.options : [];
  const labels = options.map((o) => String(o?.label ?? o?.text ?? ""));
  const reasons = [];
  for (const label of labels) {
    const trimmed = label.trim();
    // Только то, на что нельзя ответить: скобка/знак без содержания,
    // обрыв на «/», markdown, пустой вариант, опечатка «количеств».
    if (/^[(){}\[\]*.,;:+\-–—/\\]+$/.test(trimmed)) reasons.push(`знак без содержания «${trimmed}»`);
    if (/[а-яa-z0-9]\/$/.test(trimmed)) reasons.push(`обрыв «${trimmed}»`);
    if (/\*\*/.test(trimmed)) reasons.push('markdown в варианте');
    if (trimmed === '') reasons.push('пустой вариант');
    if (/количеств\s/.test(trimmed) && !/количество/.test(trimmed)) reasons.push('опечатка «количеств»');
  }
  if (reasons.length) broken.push({ id: row.id, subject: row.subject, published: row.is_published, type: row.type, text: row.text, reasons: [...new Set(reasons)] });
}

console.log('вопросов со сломанными вариантами:', broken.length);
const bySubject = {};
const byReason = {};
for (const item of broken) {
  bySubject[item.subject] = (bySubject[item.subject] || 0) + 1;
  for (const reason of item.reasons) byReason[reason.split('«')[0]] = (byReason[reason.split('«')[0]] || 0) + 1;
}
console.log('по предметам:', JSON.stringify(bySubject));
console.log('по причинам:', JSON.stringify(byReason));
console.log('\nпримеры:');
for (const item of broken.slice(0, 25)) {
  console.log(' ', item.id.slice(0, 8), '|', item.published ? 'опубл' : 'черновик', '|', item.subject, '|', item.text.slice(0, 50), '|', item.reasons.join(', '));
}
fs.writeFileSync('broken-options.json', JSON.stringify(broken, null, 2), 'utf8');
console.log('\nполный список: broken-options.json');
await db.end();
