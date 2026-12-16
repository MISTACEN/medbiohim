/**
 * У-270 — развести три строки слага `chemistry_organic_physical` и добавить
 * `is_active` в резолв.
 *
 * Скрипт-отчёт: только чтение (SELECT из прод-БД через `.env.local` + чтение
 * исходников репозитория). Ничего не пишет в БД и не меняет файлы.
 *
 * Проверяет критерий готовности из реестра (P1-4):
 *   1. одна активная строка слага `chemistry_organic_physical` (дублей нет);
 *   2. `grep -n is_active workers/api/src/routes/srs/01-summary.ts` находит
 *      фильтр в резолве предмета.
 *
 * Запуск из корня репо:
 *   node tools/ops/subjects-chem-dedupe.mjs
 *   node tools/ops/subjects-chem-dedupe.mjs --json tools/ops/out/subjects-chem-dedupe.json
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { connectDb, parseArgs, ROOT } from "./lib/db.mjs";

const CHEM_SLUG = "chemistry_organic_physical";
const SRS_RESOLVE = "workers/api/src/routes/srs/01-summary.ts";

async function main() {
  const args = parseArgs();
  const client = await connectDb();
  let report;
  try {
    const rows = (
      await client.query(
        `select id, slug, name, is_active, course_number, semester, created_at
           from subjects
          where slug = $1
          order by created_at`,
        [CHEM_SLUG],
      )
    ).rows;
    const activeRows = rows.filter((row) => row.is_active === true);
    const dupSlugs = (
      await client.query(
        `select slug, count(*)::int as n
           from subjects
          where slug is not null
          group by 1
         having count(*) > 1
          order by 2 desc`,
      )
    ).rows;
    const activeDupSlugs = (
      await client.query(
        `select slug, count(*)::int as n
           from subjects
          where slug is not null and is_active
          group by 1
         having count(*) > 1
          order by 2 desc`,
      )
    ).rows;
    const nullInactive = (
      await client.query(
        `select count(*)::int as n from subjects where slug is null and not is_active`,
      )
    ).rows[0].n;

    report = {
      slug: CHEM_SLUG,
      rows: rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        name: row.name,
        is_active: row.is_active,
        course_number: row.course_number,
        semester: row.semester,
      })),
      rows_total: rows.length,
      active_rows: activeRows.length,
      duplicate_slugs: dupSlugs,
      duplicate_active_slugs: activeDupSlugs,
      null_inactive_rows: nullInactive,
    };
  } finally {
    await client.end();
  }

  const source = await readFile(path.join(ROOT, SRS_RESOLVE), "utf8");
  const resolveBlock = source.slice(
    source.indexOf('if (!scopedSubjectId && subjectSlug)'),
    source.indexOf('if (!scopedSubjectId && subjectSlug)') + 700,
  );
  report.resolve = {
    file: SRS_RESOLVE,
    has_is_active_filter: /\.eq\(\s*["']is_active["']\s*,\s*true\s*\)/.test(resolveBlock),
    grep_line: source
      .split(/\r?\n/)
      .map((line, index) => ({ line: index + 1, text: line }))
      .filter((item) => item.text.includes("is_active"))
      .map((item) => `${item.line}:${item.text.trim()}`),
  };
  report.ok = {
    one_active_row: report.active_rows === 1,
    no_active_duplicate_slugs: report.duplicate_active_slugs.length === 0,
    resolve_filters_is_active: report.resolve.has_is_active_filter,
  };
  report.passed = Object.values(report.ok).every(Boolean);

  console.log(`У-270 · слаг ${CHEM_SLUG}`);
  console.log(`  строк слага: ${report.rows_total}, активных: ${report.active_rows}`);
  console.log(`  дублей слагов (все строки): ${report.duplicate_slugs.length}, активных дублей: ${report.duplicate_active_slugs.length}`);
  console.log(`  пустых неактивных строк (slug = null): ${report.null_inactive_rows}`);
  console.log(`  резолв ${SRS_RESOLVE}: is_active = ${report.resolve.has_is_active_filter}`);
  for (const line of report.resolve.grep_line) console.log(`    ${line}`);
  console.log(report.passed ? "  ИТОГ: критерий выполнен" : "  ИТОГ: критерий НЕ выполнен");

  if (args.json) {
    const out = path.resolve(ROOT, args.json);
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, JSON.stringify(report, null, 2) + "\n", "utf8");
    console.log(`  отчёт: ${args.json}`);
  }
  if (args.strict && !report.passed) process.exitCode = 1;
}

main().catch((error) => {
  console.error("subjects-chem-dedupe:", error.message || error);
  process.exitCode = 1;
});
