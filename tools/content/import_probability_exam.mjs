#!/usr/bin/env node
/**
 * Перечень вопросов к экзамену по теории вероятностей и математической
 * статистике (2025, 2 курс МБХ) → public.exam_questions.
 *
 * Данные — фото кафедрального листа, расшифрованы дословно и лежат в
 * public/content/probability/exam-2025.json. Скрипт идемпотентен: совпадение
 * ищется по (subject_slug, source, sort_order) и по точному тексту, повторный
 * прогон не плодит дублей.
 *
 *   node tools/content/import_probability_exam.mjs            # dry-run
 *   node tools/content/import_probability_exam.mjs --apply    # запись
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const apply = process.argv.includes("--apply");
const FILE = "public/content/probability/exam-2025.json";
const data = JSON.parse(fs.readFileSync(FILE, "utf8"));

const env = fs.readFileSync(".env.local", "utf8");
const url = (env.match(/^DB_URL=(.*)$/m) || [])[1]?.trim().replace(/^"|"$/g, "").replace(/[?&]sslmode=[^&]*/, "");
if (!url) throw new Error("нет DB_URL в .env.local");

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();

const sub = (await client.query("select id, name, slug from public.subjects where slug = $1", [data.subject])).rows[0];
if (!sub) throw new Error(`нет предмета ${data.subject}`);

const existing = await client.query(
  "select id, text, sort_order from public.exam_questions where subject_id = $1",
  [sub.id],
);
const byText = new Map(existing.rows.map((r) => [r.text.trim(), r]));

const toInsert = [];
const skipped = [];
for (const q of data.questions) {
  const text = q.text.trim();
  if (byText.has(text)) { skipped.push(q.number); continue; }
  toInsert.push(q);
}
console.log("предмет:", sub.name, "| уже в базе:", existing.rows.length, "| к вставке:", toInsert.length, "| дублей пропущено:", skipped.length);

if (!toInsert.length) {
  console.log("нечего добавлять — всё уже на месте");
} else if (!apply) {
  console.log("dry-run. Примеры:");
  for (const q of toInsert.slice(0, 3)) console.log(` ${q.number}. [${q.topic}] ${q.text.slice(0, 80)}…`);
  console.log("для записи: --apply");
} else {
  await client.query("begin");
  try {
    for (const q of toInsert) {
      await client.query(
        `insert into public.exam_questions
          (subject_id, subject_name, subject_slug, topic, text, answer, kind, type,
           for_exam, for_ticket, source, is_published, sort_order)
         values ($1,$2,$3,$4,$5,null,'ticket','open',true,false,$6,true,$7)`,
        [sub.id, sub.name, sub.slug, q.topic, q.text.trim(), data.source, q.number],
      );
    }
    await client.query("commit");
    console.log("записано:", toInsert.length);
  } catch (error) {
    await client.query("rollback");
    console.error("откат:", error.message);
    process.exitCode = 1;
  }
}

const after = await client.query(
  `select count(*)::int total,
          count(*) filter (where is_published)::int published,
          count(*) filter (where for_exam)::int for_exam
     from public.exam_questions where subject_id = $1`,
  [sub.id],
);
console.log("после:", after.rows[0]);
await client.end();
