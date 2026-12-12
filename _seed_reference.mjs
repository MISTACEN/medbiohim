import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const env = {};
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const conn = (env.DB_URL || '').replace(/([?&])sslmode=[^&]*/g, '$1').replace(/[?&]$/, '');

const TERMS = [
  ['physiology', 'осмоляльность'],
  ['physiology', 'осмотическое давление'],
  ['physiology', 'клубочковая фильтрация'],
  ['physiology', 'канальцевая реабсорбция'],
  ['physiology', 'сурфактант'],
  ['physiology', 'ауторегуляция'],
  ['physiology', 'антидиуретический гормон'],
  ['physiology', 'альдостерон'],
  ['physiology', 'гематокрит'],
  ['physiology', 'онкотическое давление'],
  ['physiology', 'минутный объём крови'],
  ['physiology', 'эритропоэтин'],
  ['physiology', 'базальный тонус'],
  ['physiology', 'гидролиз'],
  ['chemistry_organic_physical', 'буфер'],
  ['chemistry_organic_physical', 'титрование'],
  ['chemistry_organic_physical', 'изоэлектрическая точка'],
  ['chemistry_organic_physical', 'константа диссоциации'],
];

function norm(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е'); }

/** Первое предложение с термином из лекции: дословный фрагмент, не пересказ. */
function snippet(text, term) {
  const hay = norm(text);
  const at = hay.indexOf(norm(term));
  if (at < 0) return null;
  const start = Math.max(0, text.lastIndexOf('.', at) + 1, text.lastIndexOf('\n', at) + 1);
  let end = text.indexOf('.', at);
  const nextNl = text.indexOf('\n', at);
  if (end < 0 || (nextNl >= 0 && nextNl < end)) end = nextNl;
  if (end < 0) end = Math.min(text.length, at + 320);
  let out = text.slice(start, end + 1).replace(/\s+/g, ' ').trim();
  if (out.length < 40) {
    out = text.slice(Math.max(0, at - 120), Math.min(text.length, at + 220)).replace(/\s+/g, ' ').trim();
  }
  return out.length > 520 ? out.slice(0, 517) + '…' : out;
}

const chunks = [];
for (const dir of ['public/content/knowledge/physiology', 'public/content/knowledge/chemistry']) {
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    const doc = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    for (const chunk of doc.chunks || []) chunks.push({ ...chunk, dir, file });
  }
}
console.log('фрагментов лекций:', chunks.length);

const client = new pg.Client({ connectionString: conn, ssl: { rejectUnauthorized: false } });
await client.connect();
const subjects = new Map((await client.query('select slug, id from public.subjects')).rows.map((r) => [r.slug, r.id]));

let added = 0, missing = [];
for (const [slug, term] of TERMS) {
  const subjectId = subjects.get(slug);
  if (!subjectId) { missing.push(`${term} (нет предмета ${slug})`); continue; }
  let hit = null;
  for (const chunk of chunks) {
    const text = String(chunk.text || chunk.content || '');
    const found = snippet(text, term);
    if (found) { hit = { text: found, chunk }; break; }
  }
  if (!hit) { missing.push(term); continue; }
  await client.query(
    `insert into public.reference_entries (subject_id, term, definition, section, source_title, source_file)
     values ($1,$2,$3,$4,$5,$6)
     on conflict (subject_id, term) do update set definition = excluded.definition,
       section = excluded.section, source_title = excluded.source_title,
       source_file = excluded.source_file, updated_at = now()`,
    [subjectId, term, hit.text, hit.chunk.section || null, hit.chunk.source?.title || null, hit.chunk.source?.file || null],
  );
  added += 1;
  console.log(`+ ${term} ← ${hit.chunk.source?.title || hit.chunk.file}`);
}
console.log('\nвставлено/обновлено:', added);
if (missing.length) console.log('не нашлось в лекциях (пропущено, ничего не выдумывали):', missing.join(', '));
const total = (await client.query('select count(*)::int n from public.reference_entries')).rows[0].n;
const bySubject = (await client.query('select s.name, count(*)::int n from public.reference_entries r join public.subjects s on s.id=r.subject_id group by 1 order by 2 desc')).rows;
console.log('всего в справочнике:', total, '|', bySubject.map((r) => `${r.name}: ${r.n}`).join(', '));
await client.end();
