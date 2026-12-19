// У-749 (pack-43): бэкфилл questions.text_key и отчёт по дублям (subject_id, text_key).
//
// Запуск:
//   node tools/questions/backfill_text_key.mjs --dry    # только чтение, режим по умолчанию
//   node tools/questions/backfill_text_key.mjs --apply  # проставить text_key (НЕ запускать без нужды)
//
// Нормализация в SQL выражении ниже — 1:1 с public.medbiohim_question_text_key
// из database/migrations/20261219230000_question_text_key.sql и с
// questionTextKey из src/shared/questions/question-key.ts.
// До применения миграции колонки text_key нет: --dry считает ключ тем же
// SQL-выражением прямо по text, ничего не записывая. --apply требует, чтобы
// миграция уже была применена (колонка + функция).
//
// Соединение с БД — как в tools/chem/seed_attestations.mjs: pg + .env.local.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const RAW_ARGS = process.argv.slice(2);
const APPLY = RAW_ARGS.includes("--apply");
const DRY = RAW_ARGS.includes("--dry") || !APPLY;
if (RAW_ARGS.includes("--apply") && RAW_ARGS.includes("--dry")) {
  console.error("Укажите один режим: --dry или --apply.");
  process.exit(1);
}

// То же, что public.medbiohim_question_text_key(text), но для колонки q.text.
const KEY_EXPR = `regexp_replace(
  replace(
    translate(
      normalize(coalesce(q.text, ''), NFKC),
      'ABCDEFGHIJKLMNOPQRSTUVWXYZАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ',
      'abcdefghijklmnopqrstuvwxyzабвгдеёжзийклмнопрстуфхцчшщъыьэюя'
    ),
    'ё', 'е'
  ),
  '[^0-9a-zа-я]', '', 'g'
)`;

const env = {};
const envPath = path.join(REPO, ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = /^([A-Za-z_0-9]+)=(.*)$/.exec(line.trim());
    if (match) env[match[1]] = match[2];
  }
}
if (!env.DB_URL) {
  console.error(".env.local не содержит DB_URL — подключение к БД невозможно.");
  process.exit(1);
}

const { default: pg } = await import("pg");
const client = new pg.Client({
  connectionString: env.DB_URL.replace(/\?sslmode=\w+/, ""),
  ssl: { rejectUnauthorized: false },
});
client.on("error", () => {});
await client.connect();
const q = async (sql, params = []) => (await client.query(sql, params)).rows;

try {
  const hasColumn = (
    await q(
      `select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'questions' and column_name = 'text_key'`,
    )
  ).length > 0;
  const hasFunction = hasColumn
    ? (
        await q(
          `select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'medbiohim_question_text_key'`,
        )
      ).length > 0
    : false;

  const keySql = hasColumn ? `coalesce(q.text_key, ${KEY_EXPR})` : KEY_EXPR;

  const totals = (
    await q(
      `select count(*)::int total,
              count(*) filter (where q.text is null or btrim(q.text) = '')::int empty_text,
              count(*) filter (where q.is_published and q.archived_at is null)::int active
         from public.questions q`,
    )
  )[0];

  const missing = hasColumn
    ? (await q(`select count(*)::int n from public.questions where text_key is null`))[0].n
    : totals.total;

  const duplicateStats = async (whereClause) => {
    const row = (
      await q(
        `with k as (
           select q.subject_id, ${keySql} as key,
                  regexp_replace(coalesce(q.source_key, ''), ':.*', '') as bank
             from public.questions q
            where ${whereClause}
         ), d as (
           select subject_id, key, count(*)::int n, count(distinct bank)::int banks
             from k where key <> ''
            group by subject_id, key
           having count(*) > 1
         )
         select coalesce(count(*), 0)::int groups,
                coalesce(sum(n), 0)::int rows_in_dups,
                coalesce(sum(n - 1), 0)::int extra,
                coalesce(count(*) filter (where banks > 1), 0)::int cross_bank_groups
           from d`,
      )
    )[0];
    return row;
  };

  const all = await duplicateStats("true");
  const active = await duplicateStats("q.is_published and q.archived_at is null");

  const groups = await q(
    `with k as (
       select q.id, q.subject_id, coalesce(s.slug, '—') as slug, q.source_key,
              left(regexp_replace(coalesce(q.text, ''), '\\s+', ' ', 'g'), 80) as preview,
              ${keySql} as key
         from public.questions q
         left join public.subjects s on s.id = q.subject_id
     ), d as (
       select subject_id, key, min(slug) as slug, count(*)::int n
         from k where key <> ''
        group by subject_id, key
       having count(*) > 1
     )
     select d.slug, d.key, d.n,
            (select json_agg(x) from (
               select k2.id, k2.source_key, k2.preview
                 from k k2
                where k2.subject_id = d.subject_id and k2.key = d.key
                order by k2.id
                limit 3
             ) x) as items
       from d
      order by d.n desc, d.slug, d.key
      limit 30`,
  );

  console.log(`режим: ${DRY ? "dry (без записи)" : "apply"}`);
  console.log(`колонка text_key: ${hasColumn ? "есть" : "нет (миграция не применена)"} · функция medbiohim_question_text_key: ${hasFunction ? "есть" : "нет"}`);
  console.log(`вопросов в questions: ${totals.total} (активных: ${totals.active}, пустой текст: ${totals.empty_text})`);
  console.log(`без text_key: ${missing}${hasColumn ? "" : " (колонки нет — считаются все строки)"}`);
  console.log(
    `дублей по (subject_id, text_key) по всем строкам: групп ${all.groups}, строк ${all.rows_in_dups}, лишних ${all.extra}`,
  );
  console.log(
    `  из них активных (is_published and archived_at is null): групп ${active.groups}, строк ${active.rows_in_dups}, лишних ${active.extra}, межбанковых групп ${active.cross_bank_groups}`,
  );

  // До 30 примеров дублей: группы по убыванию размера, в группе — id и начало текста.
  let shown = 0;
  console.log("");
  console.log("примеры дублей (до 30 строк):");
  for (const group of groups) {
    if (shown >= 30) break;
    console.log(`  ${group.slug} ×${group.n}  key=${group.key.slice(0, 48)}${group.key.length > 48 ? "…" : ""}`);
    for (const item of group.items || []) {
      if (shown >= 30) break;
      shown += 1;
      console.log(`    ${item.id}  [${item.source_key || "—"}]  «${item.preview}»`);
    }
  }
  if (shown === 0) console.log("  (дублей не найдено)");

  if (DRY) {
    console.log("");
    console.log("(dry) в базу ничего не записано. Для записи: --apply");
  } else {
    if (!hasColumn || !hasFunction) {
      console.error("");
      console.error("--apply невозможен: сначала примените database/migrations/20261219230000_question_text_key.sql");
      process.exitCode = 1;
    } else {
      await client.query("begin");
      try {
        const res = await client.query(
          `update public.questions
              set text_key = public.medbiohim_question_text_key(text)
            where text_key is null`,
        );
        await client.query("commit");
        console.log("");
        console.log(`записано: text_key проставлен у ${res.rowCount} строк`);
      } catch (error) {
        await client.query("rollback").catch(() => {});
        console.error("запись отменена:", error.message);
        process.exitCode = 1;
      }
    }
  }
} catch (error) {
  console.error("ошибка:", error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
