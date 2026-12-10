#!/usr/bin/env node
/**
 * Перенос пробелов методички 1 на сайт: вставка вопросов и рисунков.
 *
 * Читает то, что собрал `tools/chem/methodichki_gaps.py`:
 *   data/chemistry/methodichki-2026-12-09/import.json  — вопросы, которых на сайте нет,
 *                                                        но ключ сборника их однозначно решает;
 *   data/chemistry/methodichki-2026-12-09/attach.json  — картинки (нарезка из фотографий)
 *                                                        к уже опубликованным вопросам.
 *
 * Что делает по `--apply`:
 *   - вставляет отсутствующие вопросы (source_key = dvgmu-2016-p1-<тема>:<номер>) в
 *     активную строку предмета chemistry_organic_physical, тема — из теста темы
 *     `local:t-orgchem-<тема>`, и привязывает их к этому тесту (order_index = номер задания);
 *   - прописывает `media` тем вопросам, у которых рисунка ещё нет;
 *   - НЕ трогает вопросы, у которых media уже заполнено: чужие рисунки не перетираются.
 *
 * Запуск:
 *   node tools/chem/apply_methodichki_gaps.mjs            # сухой прогон, печатает план
 *   node tools/chem/apply_methodichki_gaps.mjs --apply    # запись в одной транзакции
 *
 * Резервная копия media/новых строк — .tmp/methodichki-backup-<ts>.json (в git не идёт).
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const ROOT = process.cwd();
const DATA = path.join(ROOT, "data/chemistry/methodichki-2026-12-09");
const APPLY = process.argv.includes("--apply");
const SUBJECT_SLUG = "chemistry_organic_physical";
const STAMP = new Date().toISOString().replace(/[:.]/g, "-");
const BACKUP = path.join(ROOT, ".tmp", `methodichki-backup-${STAMP}.json`);

function readEnv(file) {
  const env = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let value = m[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    env[m[1]] = value;
  }
  return env;
}

const env = readEnv(path.join(ROOT, ".env.local"));
if (!env.DB_URL) {
  console.error("в .env.local нет DB_URL");
  process.exit(2);
}
const cs = env.DB_URL.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
const client = new pg.Client({ connectionString: cs + (cs.includes("?") ? "&" : "?") + "sslmode=no-verify" });

const importPlan = JSON.parse(fs.readFileSync(path.join(DATA, "import.json"), "utf8")).questions;
const attachPlan = JSON.parse(fs.readFileSync(path.join(DATA, "attach.json"), "utf8")).attach;

await client.connect();

const subject = (await client.query(
  `select s.id::text, s.name from public.subjects s
   where s.slug = $1 and s.is_active
   order by (select count(*) from public.modules m where m.subject_id = s.id) desc,
            s.total_hours desc nulls last
   limit 1`, [SUBJECT_SLUG])).rows[0];
if (!subject) {
  console.error("не нашлась активная строка предмета", SUBJECT_SLUG);
  process.exit(2);
}

const tests = {};
for (const theme of ["1.1", "1.2", "1.3", "1.4", "2.1", ...Array.from({ length: 13 }, (_, i) => `3.${i + 1}`)]) {
  const key = `local:t-orgchem-${theme}`;
  const row = (await client.query(
    `select id::text, topic_id::text from public.tests where source_key = $1 order by is_published desc limit 1`,
    [key])).rows[0];
  if (row) tests[key] = row;
}

const existing = new Set((await client.query(
  `select source_key from public.questions q
   join public.subjects s on s.id = q.subject_id
   where s.slug = $1 and q.source_key is not null`, [SUBJECT_SLUG])).rows.map((r) => r.source_key));

const mediaRows = (await client.query(
  `select q.id::text, q.source_key, q.media from public.questions q
   join public.subjects s on s.id = q.subject_id
   where s.slug = $1 and q.source_key is not null`, [SUBJECT_SLUG])).rows;
const byKey = new Map(mediaRows.map((r) => [r.source_key, r]));

const backup = { stamp: STAMP, subject, inserted: [], media: [], skipped: [] };
const inserts = [];
const mediaUpdates = [];

for (const question of importPlan) {
  if (existing.has(question.source_key)) {
    backup.skipped.push({ source_key: question.source_key, why: "уже есть на сайте" });
    continue;
  }
  const test = tests[question.test_source_key];
  if (!test) {
    backup.skipped.push({ source_key: question.source_key, why: `нет теста ${question.test_source_key}` });
    continue;
  }
  inserts.push({ ...question, test_id: test.id, topic_id: test.topic_id });
}

for (const entry of attachPlan) {
  for (const key of entry.source_keys) {
    const row = byKey.get(key);
    if (!row) {
      backup.skipped.push({ source_key: key, why: "нет строки под рисунок" });
      continue;
    }
    const current = Array.isArray(row.media) ? row.media : [];
    if (current.length) {
      backup.skipped.push({ source_key: key, why: "media уже заполнено" });
      continue;
    }
    mediaUpdates.push({ id: row.id, source_key: key, media: [{
      url: entry.figure.url,
      kind: "figure",
      label: entry.label,
      width: entry.figure.width ?? 0,
      height: entry.figure.height ?? 0,
    }] });
  }
}

console.log(`предмет: ${subject.name} (${subject.id})`);
console.log(`к вставке вопросов: ${inserts.length}, рисунков к существующим: ${mediaUpdates.length}, пропусков: ${backup.skipped.length}`);
for (const q of inserts) {
  console.log(`  + ${q.source_key} [${q.test_source_key}] ${q.text.slice(0, 70)} | ответ ${q.answer} | рисунок ${q.media[0]?.url.split("/").pop() ?? "—"}`);
}
for (const m of mediaUpdates.slice(0, 10)) {
  console.log(`  ~ ${m.source_key} → ${m.media[0].url.split("/").pop()}`);
}
if (mediaUpdates.length > 10) console.log(`  … ещё ${mediaUpdates.length - 10} рисунков`);

if (!APPLY) {
  console.log("\nсухой прогон: ничего не записано (--apply чтобы применить)");
  await client.end();
  process.exit(0);
}

await client.query("begin");
try {
  for (const q of inserts) {
    const inserted = (await client.query(
      `insert into public.questions
         (subject_id, module_id, topic_id, type, text, answer, options, explanation, media,
          is_published, source, source_key, answer_status)
       values ($1, (select m.module_id from public.topics m where m.id = $2), $2,
               $3::question_type, $4, $5, $6::jsonb, $7, $8::jsonb, true, 'import', $9, 'known')
       returning id::text`,
      [subject.id, q.topic_id, q.type, q.text, q.answer, JSON.stringify(q.options),
       q.explanation, JSON.stringify(q.media), q.source_key])).rows[0];
    await client.query(
      `insert into public.test_questions (test_id, question_id, order_index) values ($1, $2, $3)
       on conflict do nothing`, [q.test_id, inserted.id, q.num]);
    backup.inserted.push({ source_key: q.source_key, id: inserted.id, test_id: q.test_id });
  }
  for (const m of mediaUpdates) {
    const current = byKey.get(m.source_key);
    backup.media.push({ source_key: m.source_key, id: m.id, before: current?.media ?? null });
    await client.query(`update public.questions set media = $1::jsonb where id = $2`,
      [JSON.stringify(m.media), m.id]);
  }
  await client.query("commit");
} catch (error) {
  await client.query("rollback");
  console.error("откат:", error.message);
  await client.end();
  process.exit(1);
}

fs.mkdirSync(path.dirname(BACKUP), { recursive: true });
fs.writeFileSync(BACKUP, JSON.stringify(backup, null, 1));
console.log(`\nзаписано: вопросов ${backup.inserted.length}, рисунков ${backup.media.length}`);
console.log("резервная копия:", BACKUP);

const check = (await client.query(
  `select (select count(*) from public.questions q join public.subjects s on s.id=q.subject_id
           where s.slug=$1 and q.source_key = any($2::text[])) as inserted,
          (select count(*) from public.questions q join public.subjects s on s.id=q.subject_id
           where s.slug=$1 and jsonb_array_length(coalesce(q.media,'[]'::jsonb)) > 0) as with_media`,
  [SUBJECT_SLUG, backup.inserted.map((i) => i.source_key)])).rows[0];
console.log("проверка после записи:", check);
await client.end();
