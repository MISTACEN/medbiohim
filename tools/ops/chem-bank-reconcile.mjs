/**
 * У-025 — свести разборы и ответы прод-банка химии с репозиторием.
 * Скрипт-отчёт: только SELECT из прод-БД (через .env.local) + чтение JSON репо.
 * Ничего не пишет в БД, не ходит в сеть.
 *
 * Запуск из корня репо:
 *   node tools/ops/chem-bank-reconcile.mjs
 *   node tools/ops/chem-bank-reconcile.mjs --json tools/ops/out/chem-bank-reconcile.json
 *   node tools/ops/chem-bank-reconcile.mjs --strict   # код возврата 1 при дефектах
 */
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { connectDb, norm, parseArgs, ROOT } from "./lib/db.mjs";

const args = parseArgs();
const SUBJECT = "chemistry_organic_physical";

const readJson = async (rel) => JSON.parse(await readFile(path.join(ROOT, rel), "utf8"));

/** Считает вопросы и разборы в произвольном дереве repo-JSON (по полям explanation). */
function walkRepo(value, acc, inQuestionLike = false) {
  if (Array.isArray(value)) {
    for (const item of value) walkRepo(item, acc, inQuestionLike);
    return;
  }
  if (!value || typeof value !== "object") return;
  const hasExplanation = typeof value.explanation === "string" && value.explanation.trim() !== "";
  const looksLikeQuestion =
    ("options" in value || "answer" in value || "stem" in value) &&
    ("stem" in value || "text" in value || "options" in value || "answer" in value);
  if (looksLikeQuestion) {
    acc.questions += 1;
    if (hasExplanation) acc.explained += 1;
    else if ("explanation" in value) acc.emptyExplanationField += 1;
  }
  for (const key of Object.keys(value)) walkRepo(value[key], acc, inQuestionLike);
}

function repoStatsFromTree(tree) {
  const acc = { questions: 0, explained: 0, emptyExplanationField: 0 };
  walkRepo(tree, acc);
  return acc;
}

async function repoPart1() {
  const site = await readJson("data/chemistry/part1-collection-2026-11.json");
  const themes = (site.themes ?? []).map((theme) => ({
    id: theme.id,
    title: theme.title,
    questions: (theme.questions ?? []).length,
    answers: (theme.questions ?? []).filter((q) => String(q.answer ?? "").trim()).length,
    pairs: (theme.questions ?? []).filter((q) => (q.pairs ?? []).length).length,
  }));
  const all = (site.themes ?? []).flatMap((theme) => theme.questions ?? []);
  return {
    file: "data/chemistry/part1-collection-2026-11.json",
    themes,
    total: all.length,
    withAnswer: all.filter((q) => String(q.answer ?? "").trim()).length,
    emptyAnswer: all.filter((q) => !String(q.answer ?? "").trim()).length,
    withExplanation: all.filter((q) => String(q.explanation ?? "").trim()).length,
    matchCards: all.filter((q) => q.kind === "match").length,
    texts: all.map((q) => norm(q.stem)),
  };
}

async function repoOtherSources() {
  const out = [];
  const add = async (rel, tree) => {
    const stats = repoStatsFromTree(tree);
    out.push({ file: rel, ...stats });
  };
  await add("data/chemistry/colloquium-organic-2026-12-11.json", await readJson("data/chemistry/colloquium-organic-2026-12-11.json"));
  await add("data/chemistry/book/book2-typed.json", await readJson("data/chemistry/book/book2-typed.json"));
  await add("data/chemistry/orgchem-docx-2026-12-11.json", await readJson("data/chemistry/orgchem-docx-2026-12-11.json"));
  await add("data/chemistry/matching-2026-12-11.json", await readJson("data/chemistry/matching-2026-12-11.json"));
  const attestDir = path.join(ROOT, "public/content/chem/attestations");
  const files = (await readdir(attestDir)).filter((name) => name.endsWith(".json")).sort();
  for (const name of files) {
    await add(`public/content/chem/attestations/${name}`, await readJson(`public/content/chem/attestations/${name}`));
  }
  return out;
}

async function main() {
  const client = await connectDb();
  try {
    const totals = (
      await client.query(
        `select count(*)::int as total,
                count(*) filter (where nullif(btrim(q.explanation), '') is not null)::int as with_explanation,
                count(*) filter (where nullif(btrim(q.answer), '') is null)::int as empty_answer,
                count(*) filter (where jsonb_typeof(q.options) = 'array' and jsonb_array_length(q.options) > 0)::int as with_options,
                count(*) filter (where q.archived_at is not null)::int as archived,
                count(*) filter (where q.is_published)::int as published
           from questions q join subjects s on s.id = q.subject_id
          where s.slug = $1`,
        [SUBJECT],
      )
    ).rows[0];

    const families = (
      await client.query(
        `select case
                  when q.source_key like 'chem-part1-%' then 'chem-part1-*'
                  when q.source_key like 'dvgmu-2016-p1-%' then 'dvgmu-2016-p1-*'
                  when q.source_key like 'dvgmu-orgchem-2016%' then 'dvgmu-orgchem-2016'
                  when q.source_key like 'chem-archive:%' then 'chem-archive:*'
                  when q.source_key like 'local:%' then 'local:*'
                  when q.source_key like 'methodichka:%' then 'methodichka:*'
                  when q.source_key like 'portal_mc:%' then 'portal_mc:*'
                  when q.source_key like 'dvgmu-2017-p2%' then 'dvgmu-2017-p2'
                  when q.source_key like 'manual%' then 'manual:*'
                  else split_part(q.source_key, ':', 1)
                end as family,
                count(*)::int as total,
                count(*) filter (where nullif(btrim(q.explanation), '') is not null)::int as with_explanation,
                count(*) filter (where nullif(btrim(q.answer), '') is null)::int as empty_answer
           from questions q join subjects s on s.id = q.subject_id
          where s.slug = $1
          group by 1 order by 2 desc`,
        [SUBJECT],
      )
    ).rows;

    const part1Db = (
      await client.query(
        `select q.source_key, q.text, q.answer, q.explanation
           from questions q join subjects s on s.id = q.subject_id
          where s.slug = $1 and (q.source_key like 'chem-part1-%' or q.source_key like 'dvgmu-2016-p1-%')`,
        [SUBJECT],
      )
    ).rows;

    const repoQuestions = (
      await client.query(
        `select q.source_key, q.text, q.answer,
                (nullif(btrim(q.explanation), '') is not null) as has_explanation
           from questions q join subjects s on s.id = q.subject_id
          where s.slug = $1
            and (nullif(btrim(q.answer), '') is null or nullif(btrim(q.explanation), '') is not null)
          order by q.source_key`,
        [SUBJECT],
      )
    ).rows;

    const part1 = await repoPart1();
    const otherRepo = await repoOtherSources();

    // Сверка part1 по темам: repo → DB (обе семьи ключей).
    const byTheme = {};
    const bump = (theme, field) => {
      byTheme[theme] ??= { repo: 0, dbChemPart1: 0, dbDvgmu2016P1: 0 };
      byTheme[theme][field] += 1;
    };
    for (const theme of part1.themes) for (let i = 0; i < theme.questions; i += 1) bump(theme.id, "repo");
    for (const row of part1Db) {
      const key = String(row.source_key || "");
      if (key.startsWith("chem-part1-")) {
        const m = key.match(/^chem-part1-t(\d+)_(\d+)-/);
        if (m) bump(`${m[1]}.${m[2]}`, "dbChemPart1");
      } else if (key.startsWith("dvgmu-2016-p1-")) {
        const m = key.match(/^dvgmu-2016-p1-(\d+\.\d+)/);
        if (m) bump(m[1], "dbDvgmu2016P1");
      }
    }
    const themeRows = Object.keys(byTheme)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((id) => ({ id, ...byTheme[id] }));

    // Сверка текстов part1: сколько вопросов репо не находятся в БД (по нормализованному тексту).
    const dbTexts = new Set(part1Db.map((row) => norm(row.text)));
    const repoTexts = new Set(part1.texts);
    const repoMissingInDb = part1.texts.filter((text) => !dbTexts.has(text));
    const dbExtraNotInRepo = part1Db.filter((row) => !repoTexts.has(norm(row.text)));

    const dbDupTexts = (() => {
      const seen = new Map();
      for (const row of part1Db) {
        const key = norm(row.text);
        seen.set(key, (seen.get(key) || 0) + 1);
      }
      return [...seen.values()].filter((n) => n > 1).length;
    })();

    const report = {
      generatedAt: new Date().toISOString(),
      subject: SUBJECT,
      db: { totals, families },
      repo: {
        part1: {
          file: part1.file,
          total: part1.total,
          withAnswer: part1.withAnswer,
          emptyAnswer: part1.emptyAnswer,
          withExplanation: part1.withExplanation,
          matchCards: part1.matchCards,
          themes: part1.themes,
        },
        other: otherRepo,
      },
      reconcile: {
        themes: themeRows,
        part1: {
          repoTotal: part1.total,
          dbChemPart1: part1Db.filter((r) => String(r.source_key).startsWith("chem-part1-")).length,
          dbDvgmu2016P1: part1Db.filter((r) => String(r.source_key).startsWith("dvgmu-2016-p1-")).length,
          repoQuestionsMissingInDb: repoMissingInDb.length,
          repoQuestionsMissingInDbSamples: repoMissingInDb.slice(0, args.limit),
          dbPart1NotInRepo: dbExtraNotInRepo.length,
          dbPart1NotInRepoSamples: dbExtraNotInRepo.slice(0, args.limit).map((r) => ({ source_key: r.source_key, text: String(r.text).slice(0, 90) })),
          dbDuplicateTexts: dbDupTexts,
        },
        defects: {
          dbEmptyAnswer: totals.empty_answer,
          dbNoExplanation: totals.total - totals.with_explanation,
          dbEmptyAnswerRows: repoQuestions.filter((r) => !String(r.answer ?? "").trim()).slice(0, args.limit),
        },
      },
    };

    const out = [];
    out.push(`ХИМИЯ (${SUBJECT}) — прод-БД против репозитория (${report.generatedAt})`);
    out.push(`БД: всего ${totals.total}, с разбором ${totals.with_explanation}, пустой ответ ${totals.empty_answer}, с вариантами ${totals.with_options}, опубликовано ${totals.published}, в архиве ${totals.archived}`);
    out.push("");
    out.push("Банки БД (семья source_key | всего | с разбором | пустой ответ):");
    for (const row of families) out.push(`  ${row.family.padEnd(20)} ${String(row.total).padStart(5)}  ${String(row.with_explanation).padStart(5)}  ${String(row.empty_answer).padStart(5)}`);
    out.push("");
    out.push("Репозиторий: part1-collection — " + `${part1.total} вопросов, ответов ${part1.withAnswer}, пустых ${part1.emptyAnswer}, разборов ${part1.withExplanation}, match-карточек ${part1.matchCards}`);
    for (const src of otherRepo) out.push(`  ${src.file}: вопросов ${src.questions}, с разбором ${src.explained}`);
    out.push("");
    out.push("part1 по темам (тема | репо | chem-part1-* | dvgmu-2016-p1-*):");
    for (const row of themeRows) out.push(`  ${row.id.padEnd(5)} ${String(row.repo).padStart(3)}  ${String(row.dbChemPart1).padStart(4)}  ${String(row.dbDvgmu2016P1).padStart(4)}`);
    out.push("");
    out.push(`part1: в БД chem-part1-* ${report.reconcile.part1.dbChemPart1}, dvgmu-2016-p1-* ${report.reconcile.part1.dbDvgmu2016P1}; текстов репо нет в БД: ${repoMissingInDb.length}; строк БД вне репо: ${dbExtraNotInRepo.length}; дублей текста в part1-семьях: ${dbDupTexts}`);
    out.push(`Дефекты БД: пустой ответ — ${totals.empty_answer} (список в JSON), без разбора — ${totals.total - totals.with_explanation}`);
    if (repoMissingInDb.length) out.push("Примеры текстов репо, которых нет в БД: " + JSON.stringify(repoMissingInDb.slice(0, 5), null, 0));
    const text = out.join("\n");
    console.log(text);

    if (args.json) {
      await mkdir(path.dirname(path.join(ROOT, args.json)), { recursive: true });
      await writeFile(path.join(ROOT, args.json), JSON.stringify(report, null, 2), "utf8");
      console.log(`\nJSON: ${args.json}`);
    }
    if (args.strict && (totals.empty_answer > 0 || totals.total - totals.with_explanation > 0 || repoMissingInDb.length > 0)) process.exitCode = 1;
  } finally {
    await client.end();
  }
}

await main();
