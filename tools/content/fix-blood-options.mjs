/**
 * Точечная чистка банка физиологии (B-273, У-026), часть, которую можно
 * исправить без источника кафедры:
 *
 *  1. «132-164 г/» → «132-164 г/л» — потеряна единица.
 *  2. «количеств лейкоцитов» → «количество лейкоцитов»; степени в вариантах
 *     приведены к виду ×10⁹/л (в остальных вариантах вопроса «х 109/л» —
 *     потерянный верхний индекс).
 *  3. Заголовки тем, импортированные как вопросы: текст совпадает с названием
 *     темы и нет вариантов ответа — такие строки снимаются с публикации
 *     (это не вопрос, студент не может на них ответить).
 *
 * Чего скрипт НЕ делает: не восстанавливает утерянные α/β (B-272) и не
 * додумывает обрезанные варианты — для них нужен источник кафедры.
 *
 * Запуск: node _fix_blood_options.mjs [--apply]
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
const changes = [];

// 1. Потерянная единица измерения.
{
  const row = (await db.query(
    `select id, options::jsonb o from public.questions where subject_id=$1 and options::text like '%г/\"%'`, [S])).rows[0];
  if (row) {
    const options = row.o.map((option) => ({ ...option, label: option.label.replace(/г\/\s*$/, 'г/л') }));
    changes.push({ id: row.id, kind: 'unit', before: row.o, after: options, sql: 'options' });
  }
}

// 2. Опечатка и степени.
{
  const row = (await db.query(
    `select id, options::jsonb o from public.questions where subject_id=$1 and options::text like '%количеств лейкоцит%'`, [S])).rows[0];
  if (row) {
    const options = row.o.map((option) => ({
      ...option,
      label: option.label
        .replace(/количеств /, 'количество ')
        .replace(/(\d)[.,](\d)\s*[хx]\s*10\^?9\s*\/л/gi, '$1,$2×10⁹/л')
        .replace(/(\d)\s*[хx]\s*109\s*\/л/gi, '$1×10⁹/л'),
    }));
    changes.push({ id: row.id, kind: 'typo+power', before: row.o, after: options, sql: 'options' });
  }
}

// 3. Заголовки разделов, импортированные как «открытые вопросы».
//    Их текст — название подраздела, вариантов нет, ответить нельзя.
//    Длинные экзаменационные вопросы («Физиология эритроцитов: строение и
//    функции…») сюда НЕ попадают: это настоящее задание.
{
  const rows = (await db.query(
    `select id, btrim(text) text from public.questions
      where subject_id=$1 and is_published and (options is null or jsonb_array_length(options::jsonb)=0)
        and lower(btrim(text, '. ')) in ('физиология эритроцитов', 'физиология лейкоцитов')`, [S])).rows;
  for (const row of rows) changes.push({ id: row.id, kind: 'topic-header', text: row.text, sql: 'unpublish' });
}

console.log(`найдено правок: ${changes.length}`);
for (const change of changes) {
  if (change.sql === 'unpublish') { console.log('  снять с публикации', change.id.slice(0, 8), '|', change.text); continue; }
  const before = change.before.map((o) => o.label).join(' · ');
  const after = change.after.map((o) => o.label).join(' · ');
  console.log(`  ${change.id.slice(0, 8)} [${change.kind}]\n    было:  ${before}\n    стало: ${after}`);
}

if (!apply) { console.log('\nсухой прогон: запусти с --apply, чтобы записать'); await db.end(); process.exit(0); }

for (const change of changes) {
  if (change.sql === 'options') {
    await db.query('update public.questions set options=$2::jsonb where id=$1', [change.id, JSON.stringify(change.after)]);
  } else {
    await db.query('update public.questions set is_published=false where id=$1', [change.id]);
  }
}
console.log(`\nзаписано правок: ${changes.length}`);

// Проверка после записи: обрезков единицы и опечатки больше нет.
for (const [name, where] of [['г/ без л', `options::text like '%г/\"%'`], ['«количеств лейкоцит»', `options::text like '%количеств лейкоцит%'`]]) {
  const left = (await db.query(`select count(*)::int n from public.questions where subject_id=$1 and (${where})`, [S])).rows[0].n;
  console.log(`после записи — ${name}: ${left}`);
}
const openLeft = (await db.query(
  `select count(*)::int n from public.questions q join public.topics t on t.id=q.topic_id
    where q.subject_id=$1 and q.is_published and (q.options is null or jsonb_array_length(q.options::jsonb)=0)
      and lower(regexp_replace(btrim(q.text),'[.:\\s]+$','')) = lower(regexp_replace(btrim(t.title),'[.:\\s]+$',''))`, [S])).rows[0].n;
console.log('после записи — заголовков среди вопросов:', openLeft);
await db.end();
