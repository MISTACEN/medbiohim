/**
 * У-073 — сверить косметику темы 1.4: «п- аминофенол», «п- метоксианилин»,
 * options строками у 1.4-21 и 1.4-27.
 * Скрипт-отчёт: чтение data/chemistry/part1-collection-2026-11.json +
 * SELECT из прод-БД (через .env.local). Ничего не пишет.
 *
 * Запуск из корня репо:
 *   node tools/ops/chem-1.4-cosmetics-check.mjs
 *   node tools/ops/chem-1.4-cosmetics-check.mjs --json tools/ops/out/chem-1.4-cosmetics-check.json
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { connectDb, parseArgs, ROOT } from "./lib/db.mjs";

const args = parseArgs();
const SUBJECT = "chemistry_organic_physical";
const SITE = "data/chemistry/part1-collection-2026-11.json";
const SPACE_AFTER_HYPHEN = /п-\s+[а-яё]/u;
const TARGET_KEYS = [
  "dvgmu-2016-p1-1.4:21", "dvgmu-2016-p1-1.4:23", "dvgmu-2016-p1-1.4:27", "dvgmu-2016-p1-1.4:28",
  "dvgmu-orgchem-2016:1.4-21", "dvgmu-orgchem-2016:1.4-23", "dvgmu-orgchem-2016:1.4-27", "dvgmu-orgchem-2016:1.4-28",
  "chem-part1-t1_4-q021", "chem-part1-t1_4-q023", "chem-part1-t1_4-q027", "chem-part1-t1_4-q028",
  "local:1.4-21", "local:1.4-23", "local:1.4-27", "local:1.4-28",
  "methodichka:1.4:21", "methodichka:1.4:23", "methodichka:1.4:27", "methodichka:1.4:28",
];

function optionShape(options) {
  if (!Array.isArray(options) || options.length === 0) return "empty";
  const first = options[0];
  if (typeof first === "string") return "strings";
  if (!first || typeof first !== "object") return "other";
  return ["key", "id", "correct", "label", "side"].filter((field) => field in first).join("+") || "objects";
}

function labelsOf(options) {
  if (!Array.isArray(options)) return [];
  return options.map((o) => (typeof o === "string" ? o : String(o.label ?? o.text ?? "")));
}

async function main() {
  const site = JSON.parse(await readFile(path.join(ROOT, SITE), "utf8"));
  const theme14 = (site.themes ?? []).find((t) => t.id === "1.4");
  const repoCards = (theme14?.questions ?? []);
  const repoSpaceDash = repoCards
    .filter((q) => SPACE_AFTER_HYPHEN.test(JSON.stringify(q)))
    .map((q) => ({
      id: `1.4:${q.number}`,
      stem: q.stem,
      options: q.options,
      answer: q.answer,
      answerRaw: q.answerRaw,
      spaces: (JSON.stringify(q).match(/п-\s+[а-яё]+/gu) || []).slice(0, 6),
    }));
  const repoOptionsStrings = repoCards
    .filter((q) => (q.options ?? []).length > 0 && (q.options ?? []).every((o) => typeof o === "string"))
    .map((q) => `1.4:${q.number}`);
  const repo21 = repoCards.find((q) => String(q.number) === "21");
  const repo27 = repoCards.find((q) => String(q.number) === "27");

  const client = await connectDb();
  try {
    const target = (
      await client.query(
        `select q.source_key, q.type, q.answer, q.options, q.text,
                (nullif(btrim(q.explanation), '') is not null) as has_explanation
           from questions q join subjects s on s.id = q.subject_id
          where s.slug = $1 and q.source_key = any($2::text[])
          order by q.source_key`,
        [SUBJECT, TARGET_KEYS],
      )
    ).rows;
    const targetRows = target.map((row) => ({
      source_key: row.source_key,
      type: row.type,
      answer: row.answer,
      optionShape: optionShape(row.options),
      optionLabels: labelsOf(row.options),
      hasExplanation: row.has_explanation,
      spaceLabels: labelsOf(row.options).filter((label) => SPACE_AFTER_HYPHEN.test(label)),
    }));

    const spaceDb = (
      await client.query(
        `select q.source_key, q.text, q.options::text as options, q.answer, q.explanation
           from questions q join subjects s on s.id = q.subject_id
          where s.slug = $1
            and (q.text ~ 'п-\\s+[а-яё]' or q.options::text ~ 'п-\\s+[а-яё]'
                 or coalesce(q.explanation, '') ~ 'п-\\s+[а-яё]' or coalesce(q.answer, '') ~ 'п-\\s+[а-яё]')
          order by q.source_key`,
        [SUBJECT],
      )
    ).rows.map((row) => ({
      source_key: row.source_key,
      text: String(row.text ?? "").slice(0, 120),
      answer: row.answer,
      spaces: (JSON.stringify(row).match(/п-\s+[а-яё]+/gu) || []).slice(0, 4),
    }));

    const shapes = (
      await client.query(
        `select case
                  when q.options is null or jsonb_typeof(q.options) <> 'array' or jsonb_array_length(q.options) = 0 then 'empty'
                  when jsonb_typeof(q.options->0) = 'string' then 'strings'
                  else (select string_agg(k, '+' order by k) from (select distinct jsonb_object_keys(o) k from jsonb_array_elements(q.options) o) x)
                end as shape,
                count(*)::int as n
           from questions q join subjects s on s.id = q.subject_id
          where s.slug = $1
          group by 1 order by 2 desc`,
        [SUBJECT],
      )
    ).rows;

    const openWithOptions = (
      await client.query(
        `select regexp_replace(q.source_key, '^chem-part1-(t[0-9_]+)-.*$', '\\1') as bucket, count(*)::int as n
           from questions q join subjects s on s.id = q.subject_id
          where s.slug = $1 and q.type = 'open'
            and jsonb_typeof(q.options) = 'array' and jsonb_array_length(q.options) > 0
          group by 1 order by 2 desc`,
        [SUBJECT],
      )
    ).rows;
    const openWithOptions14 = (
      await client.query(
        `select q.source_key, q.answer, left(q.text, 90) as text,
                (select string_agg(coalesce(o->>'label', ''), ' | ' order by ord)
                   from jsonb_array_elements(q.options) with ordinality as t(o, ord)) as labels
           from questions q join subjects s on s.id = q.subject_id
          where s.slug = $1 and q.source_key like 'chem-part1-t1_4-%'
            and q.type = 'open' and jsonb_typeof(q.options) = 'array' and jsonb_array_length(q.options) > 0
          order by q.source_key`,
        [SUBJECT],
      )
    ).rows;

    const report = {
      generatedAt: new Date().toISOString(),
      repo: {
        file: SITE,
        theme14Cards: repoCards.length,
        spaceDashCards: repoSpaceDash,
        spaceDashCount: repoSpaceDash.length,
        optionsAsStrings: repoOptionsStrings.length,
        card21: repo21 ? { options: repo21.options, answer: repo21.answer, optionsType: typeof repo21.options?.[0] } : null,
        card27: repo27 ? { options: repo27.options, answer: repo27.answer, optionsType: typeof repo27.options?.[0] } : null,
      },
      db: {
        target: targetRows,
        spaceDashAll: spaceDb,
        optionsShapes: shapes,
        openWithOptions,
        openWithOptions14,
      },
      verdict: {
        spanDashLabels: spaceDb.length === 0 ? "в БД нет 'п- ' с пробелом" : `в БД осталось ${spaceDb.length}`,
        optionsStrings: (shapes.find((s) => s.shape === "strings")?.n ?? 0) === 0,
        targetKeyFormats: targetRows.map((row) => `${row.source_key}: ${row.optionShape}`),
      },
    };

    const lines = [];
    lines.push("ХИМИЯ — косметика 1.4 и options (У-073)");
    lines.push(`Репо: карточек в теме 1.4 — ${repoCards.length}; с «п- » (пробел после дефиса) — ${repoSpaceDash.length}: ${repoSpaceDash.map((c) => c.id + " " + c.spaces.join(",")).join("; ")}`);
    lines.push(`Репо: 1.4:21 options = ${JSON.stringify(repo21?.options)} (тип элементов: ${typeof repo21?.options?.[0]}); 1.4:27 options = ${JSON.stringify(repo27?.options)} (тип: ${typeof repo27?.options?.[0]})`);
    lines.push(`Репо: карточек с options-строками в теме 1.4 — ${repoOptionsStrings.length}`);
    lines.push("");
    lines.push("БД, целевые ключи (source_key | format options | ответ | разбор):");
    for (const row of targetRows) lines.push(`  ${row.source_key.padEnd(30)} ${row.optionShape.padEnd(14)} ${String(row.answer).padEnd(6)} ${row.hasExplanation ? "да" : "нет"}${row.spaceLabels.length ? " | ПРОБЕЛ: " + row.spaceLabels.join(", ") : ""}`);
    lines.push("");
    lines.push(`БД: «п- » с пробелом во всей химии — ${spaceDb.length}${spaceDb.length ? ": " + spaceDb.map((r) => r.source_key + " (" + r.spaces.join(",") + ")").join("; ") : ""}`);
    lines.push("БД: формы options по всей химии: " + shapes.map((s) => `${s.shape}=${s.n}`).join(", "));
    lines.push("");
    lines.push(`БД: вопросы типа open с непустыми options — ${openWithOptions.reduce((s, r) => s + r.n, 0)} (все в chem-part1-*): ${openWithOptions.map((r) => `${r.bucket}=${r.n}`).join(", ") || "—"}`);
    for (const row of openWithOptions14) lines.push(`  open+options ${row.source_key}: ответ «${row.answer}» — варианты ${row.labels}`);
    const text = lines.join("\n");
    console.log(text);
    if (args.json) {
      await mkdir(path.dirname(path.join(ROOT, args.json)), { recursive: true });
      await writeFile(path.join(ROOT, args.json), JSON.stringify(report, null, 2), "utf8");
      console.log(`\nJSON: ${args.json}`);
    }
  } finally {
    await client.end();
  }
}

await main();
