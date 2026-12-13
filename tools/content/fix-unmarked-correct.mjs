/**
 * Детерминированная чистка: вопросы-「загадки」 и косметика слогов.
 *
 *  1. Опубликованный закрытый вопрос БЕЗ отмеченного верного варианта —
 *     проверить ответ невозможно (любой ответ «неверный»). Снимаем с
 *     публикации: это не контент, а поломка.
 *  2. Косметика: «п- аминофенол» (пробел после дефиса), двойные пробелы,
 *     пробел перед запятой/точкой — правим в вариантах и стемах.
 *
 * Запуск: node tools/content/fix-unmarked-correct.mjs [--apply]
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

// 1. Без верного варианта.
const unmarked = (await db.query(
  `select id, left(text, 70) text, subject_id
     from public.questions
    where is_published and archived_at is null and type = 'mcq'
      and options is not null and jsonb_array_length(options::jsonb) > 0
      and not exists (select 1 from jsonb_array_elements(options::jsonb) e where (e->>'correct')::boolean is true)`)).rows;
console.log('опубликованных без верного варианта:', unmarked.length);
for (const row of unmarked.slice(0, 12)) console.log('  ', row.id.slice(0, 8), '|', row.text);

// 2. Косметика.
const cosmeticSql = `(options::text ~ '[а-яa-z]- [а-яa-z]' or options::text ~ ' {2,}' or options::text ~ ' [,.;:]')`;
const cosmetic = (await db.query(
  `select id, options::jsonb options, text from public.questions
    where archived_at is null and options is not null and ${cosmeticSql} limit 200`)).rows;

const tidy = (value) => String(value)
  .replace(/([а-яa-z])-\s+([а-яa-z])/gi, '$1-$2')  // «п- аминофенол» → «п-аминофенол»
  .replace(/\s{2,}/g, ' ')
  .replace(/\s+([,.;:])/g, '$1')
  .trim();

const cosmeticChanges = [];
for (const row of cosmetic) {
  // Варианты правим по индексу: indexOf по подписи находил ЧУЖОЙ вариант,
  // если подпись повторялась, и сухой прогон «показывал» замену
  // «ИК-спектроскопия» → «масс-спектрометрия» на ровном месте.
  const before = row.options.map((o) => String(o?.label || ""));
  const after = row.options.map((o) => ({ ...o, label: tidy(String(o?.label || "")) }));
  const textAfter = tidy(row.text);
  if (after.some((o, i) => o.label !== before[i]) || textAfter !== row.text) {
    cosmeticChanges.push({ id: row.id, before, after, textBefore: row.text, textAfter });
  }
}
console.log('\nкосметика к правке:', cosmeticChanges.length);
for (const change of cosmeticChanges.slice(0, 8)) {
  // Диф строим ДО фильтрации: filter сдвигает индексы, и сравнение
  // показывает не тот вариант («ИК-спектроскопия» → «масс-спектрометрия»).
  const diff = change.after
    .map((o, i) => (o.label !== change.before[i] ? `«${change.before[i]}» → «${o.label}»` : null))
    .filter(Boolean);
  console.log('  ', change.id.slice(0, 8), '|', diff.slice(0, 2).join('; '), change.textAfter !== change.textBefore ? '| стем поправлен' : '');
}

if (!apply) { console.log('\nсухой прогон'); await db.end(); process.exit(0); }

// 13.12: снимать с публикации можно ТОЛЬКО закрытый вопрос, где ответ не
// называется ни одним вариантом и не является последовательностью цифр.
// Иначе под нож попадали matching-вопросы (209) и задачи на порядок (22):
// у них нет флага correct by design — порядок/соответствие приходит из
// `answer`, а рантайм выставляет requires_order сам (проверено на проде:
// `requires_order: true` для вопроса «Укажите ряд возрастания…»).
const digitAnswer = /^[1-9]{2,6}$/;
for (const row of unmarked) {
  if (row.type !== "mcq") continue;
  const answer = String(row.answer || "").trim();
  if (!answer || digitAnswer.test(answer)) continue;
  const labels = (row.options || []).map((option) => String(option?.label || "").trim().toLowerCase());
  if (labels.includes(answer.toLowerCase())) {
    // Ответ называет вариант — это потерянный флаг correct, а не мусор.
    console.log('нужен ручной флаг correct:', row.id.slice(0, 8), '|', answer);
    continue;
  }
  await db.query('update public.questions set is_published=false where id=$1', [row.id]);
}
for (const change of cosmeticChanges) {
  await db.query('update public.questions set options=$2::jsonb, text=$3 where id=$1', [change.id, JSON.stringify(change.after), change.textAfter]);
}
console.log(`\nзаписано: проверено «без флага» ${unmarked.length} (сняты только реально сломанные, см. лог), косметика ${cosmeticChanges.length}`);
const leftUnmarked = (await db.query(
  `select count(*)::int n from public.questions where is_published and archived_at is null and type = 'mcq'
     and options is not null and jsonb_array_length(options::jsonb) > 0
     and not exists (select 1 from jsonb_array_elements(options::jsonb) e where (e->>'correct')::boolean is true)`)).rows[0].n;
const leftCosmetic = (await db.query(`select count(*)::int n from public.questions where archived_at is null and options is not null and ${cosmeticSql}`)).rows[0].n;
console.log('после записи — без верного:', leftUnmarked, '| косметики:', leftCosmetic);
await db.end();
