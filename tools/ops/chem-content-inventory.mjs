/**
 * У-271 — опись и план: у химии контент разорван между «Материалами» и порталом.
 *
 * Скрипт-отчёт: только чтение (файлы репозитория + SELECT из прод-БД через
 * `.env.local`). Ничего не пишет в БД и не меняет контент.
 *
 * Считает по каждому хранилищу химии: сколько единиц, сколько знаков текста и
 * под каким слагом они лежат в БД. Расхождение слагов (`organic_chemistry` в
 * лекциях против `chemistry_organic_physical` в строке предмета) — отдельный
 * вердикт: именно из-за него карточка предмета показывает «Лекции 0».
 *
 * Запуск из корня репо:
 *   node tools/ops/chem-content-inventory.mjs
 *   node tools/ops/chem-content-inventory.mjs --json tools/ops/out/chem-content-inventory.json
 */
import { readFile, readdir, writeFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { connectDb, parseArgs, ROOT } from "./lib/db.mjs";

const CHEM_SLUG = "chemistry_organic_physical";
const CHEM_LECTURE_SLUGS = [CHEM_SLUG, "organic_chemistry", "inorganic_chemistry", "chemistry"];

const stripHtml = (value) =>
  String(value ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

const chars = (value) => String(value ?? "").length;
const num = (value) => Number(value ?? 0) || 0;

async function readJsonDir(relDir, filter) {
  const dir = path.join(ROOT, relDir);
  let names = [];
  try {
    names = (await readdir(dir)).filter((name) => name.endsWith(".json") && filter(name)).sort();
  } catch {
    return { dir: relDir, files: 0, items: 0, chars: 0, entries: [] };
  }
  const entries = [];
  let items = 0;
  let textChars = 0;
  for (const name of names) {
    const rel = path.join(relDir, name).replaceAll("\\", "/");
    const raw = await readFile(path.join(ROOT, rel), "utf8");
    let json;
    try {
      json = JSON.parse(raw);
    } catch {
      entries.push({ file: rel, items: 0, chars: 0, error: "invalid json" });
      continue;
    }
    let count = 0;
    let text = "";
    if (Array.isArray(json)) {
      count = json.length;
      text = json
        .map((item) => [item?.text, item?.question, item?.explanation, stripHtml(item?.html)].filter(Boolean).join(" "))
        .join(" ");
    } else if (Array.isArray(json?.chunks)) {
      count = json.chunks.length;
      text = json.chunks.map((chunk) => chunk?.text || "").join(" ");
    } else if (Array.isArray(json?.items)) {
      count = json.items.length;
      text = json.items.map((item) => [item?.title, stripHtml(item?.html)].filter(Boolean).join(" ")).join(" ");
    } else if (Array.isArray(json?.questions)) {
      count = json.questions.length;
      text = json.questions
        .map((q) => [q?.text, q?.question, q?.explanation].filter(Boolean).join(" "))
        .join(" ");
    } else {
      text = raw;
      count = 1;
    }
    items += count;
    textChars += chars(text);
    entries.push({ file: rel, items: count, chars: chars(text), bytes: chars(raw) });
  }
  return { dir: relDir, files: names.length, items, chars: textChars, entries };
}

async function readMarkdownDir(relDir) {
  const dir = path.join(ROOT, relDir);
  let names = [];
  try {
    names = (await readdir(dir)).filter((name) => name.endsWith(".md")).sort();
  } catch {
    return { dir: relDir, files: 0, chars: 0, entries: [] };
  }
  const entries = [];
  let total = 0;
  for (const name of names) {
    const raw = await readFile(path.join(dir, name), "utf8");
    total += raw.length;
    entries.push({ file: `${relDir}/${name}`, chars: raw.length });
  }
  return { dir: relDir, files: names.length, chars: total, entries };
}

async function main() {
  const args = parseArgs();
  const client = await connectDb();
  const db = {};
  try {
    const subjects = (
      await client.query(
        `select id, slug, name, is_active, course_number, semester
           from subjects
          where slug = any($1::text[])
          order by slug`,
        [CHEM_LECTURE_SLUGS],
      )
    ).rows;
    db.subjects = subjects;

    db.lectures = (
      await client.query(
        `select subject_slug,
                count(*)::int as total,
                count(*) filter (where is_published)::int as published,
                coalesce(sum(length(coalesce(body_markdown, ''))), 0)::bigint as chars
           from histology_lectures
          where subject_slug = any($1::text[])
          group by 1
          order by 1`,
        [CHEM_LECTURE_SLUGS],
      )
    ).rows.map((row) => ({ ...row, chars: String(row.chars) }));

    const chemSubject = subjects.find((row) => row.slug === CHEM_SLUG);
    if (chemSubject?.id) {
      db.materials = (
        await client.query(
          `select type, count(*)::int as total, count(*) filter (where is_published)::int as published
             from materials
            where subject_id = $1
            group by 1
            order by 2 desc`,
          [chemSubject.id],
        )
      ).rows;
      db.materials_total = (
        await client.query(
          `select count(*)::int as total, count(*) filter (where is_published)::int as published
             from materials where subject_id = $1`,
          [chemSubject.id],
        )
      ).rows[0];
      db.questions = (
        await client.query(
          `select count(*)::int as total,
                  count(*) filter (where is_published)::int as published,
                  count(*) filter (where is_published and length(coalesce(explanation, '')) = 0)::int as no_explanation
             from questions
            where subject_id = $1`,
          [chemSubject.id],
        )
      ).rows[0];
      db.exam_questions = (
        await client.query(
          `select count(*)::int as total,
                  count(*) filter (where is_published)::int as published
             from exam_questions where subject_id = $1`,
          [chemSubject.id],
        )
      ).rows[0];
    }
  } finally {
    await client.end();
  }

  const repo = {
    lectureFiles: await readMarkdownDir("public/content/lectures/chemistry"),
    knowledgePortal: await readJsonDir("public/content/knowledge/chemistry", (n) => n.startsWith("portal")),
    knowledgeLectures: await readJsonDir("public/content/knowledge/chemistry", (n) => n.startsWith("lectures")),
    portalSummaries: await readJsonDir("public/content/portals", (n) => /^lectures-chem.*\.json$/.test(n)),
    portalArchiveTasks: await readJsonDir("public/content/portals", (n) => /^mc-chem-archive.*\.json$/.test(n)),
    portalTopicTasks: await readJsonDir(
      "public/content/portals",
      (n) => /^mc-chem.*\.json$/.test(n) && !/^mc-chem-archive/.test(n),
    ),
    chemStructures: await readJsonDir("public/content/portals", (n) => n === "chem-sdf.json"),
  };

  const publishedLecturesForSubjectSlug = db.lectures
    .filter((row) => row.subject_slug === CHEM_SLUG)
    .reduce((sum, row) => sum + num(row.published), 0);
  const orphanLectures = db.lectures.filter(
    (row) => row.subject_slug !== CHEM_SLUG && num(row.published) > 0,
  );

  const portalTextChars =
    repo.portalSummaries.chars + repo.portalArchiveTasks.chars + repo.portalTopicTasks.chars;
  const materialsPublished = num(db.materials_total?.published);

  const findings = [];
  if (publishedLecturesForSubjectSlug === 0 && orphanLectures.length) {
    findings.push({
      code: "LECTURES_UNDER_OTHER_SLUG",
      text:
        `Опубликованные лекции химии лежат в histology_lectures под subject_slug ` +
        `${orphanLectures.map((row) => `«${row.subject_slug}» (${row.published})`).join(", ")}, ` +
        `а строка предмета имеет slug «${CHEM_SLUG}». GET /lectures?subject=${CHEM_SLUG} отдаёт 0 — ` +
        `карточка предмета показывает «Лекции 0» при ${orphanLectures.reduce((s, r) => s + num(r.published), 0)} живых лекциях.`,
    });
  }
  if (materialsPublished > 0) {
    findings.push({
      code: "MATERIALS_NOW_PRESENT",
      text: `В БД у предмета ${materialsPublished} опубликованных материалов — «Материалы» больше не пустые (в аудите 30.11 было 0).`,
    });
  }
  if (portalTextChars > 0) {
    findings.push({
      code: "PORTAL_HOLDS_MAIN_CORPUS",
      text: `Портал (public/content/portals) держит ${portalTextChars} знаков текста в ${repo.portalSummaries.files + repo.portalArchiveTasks.files + repo.portalTopicTasks.files} файлах — это основной корпус химии, он не виден во вкладках «Лекции»/«Материалы».`,
    });
  }
  if (repo.lectureFiles.files > 0 && publishedLecturesForSubjectSlug > 0) {
    findings.push({
      code: "REPO_LECTURES_DUPLICATE_DB",
      text: `В репозитории ${repo.lectureFiles.files} .md-лекций химии (${repo.lectureFiles.chars} знаков) — сверить с БД-лекциями, чтобы не держать два источника.`,
    });
  }

  const plan = [
    {
      step: 1,
      task: "Свести слаг лекций химии",
      detail: `В histology_lectures привести subject_slug к «${CHEM_SLUG}» (или резолвить canonical slug в GET /lectures) — после этого «Лекции» карточки покажут ${orphanLectures.reduce((s, r) => s + num(r.published), 0)} лекций вместо 0.`,
      acceptance: "GET /lectures?subject=chemistry_organic_physical возвращает те же >0 лекций, что и ?subject=organic_chemistry",
    },
    {
      step: 2,
      task: "Портал → «Материалы»",
      detail: `Разложить корпус портала (${portalTextChars} знаков: конспекты lectures-chem*, архив mc-chem-archive*, тематические mc-chem*) по типам вкладки «Материалы» (конспект/задания), оставив портал витриной ссылок.`,
      acceptance: "в «Материалах» химии видны конспекты и архив заданий, а не только файлы; счётчики совпадают с описью",
    },
    {
      step: 3,
      task: "Убрать двойной источник лекций",
      detail: `${repo.lectureFiles.files} .md в public/content/lectures/chemistry и ${orphanLectures.reduce((s, r) => s + num(r.published), 0)} лекций в БД — оставить один источник (БД) или зафиксировать, что .md — исходник для импорта.`,
      acceptance: "в docs указан один источник; расхождения по числу лекций нет",
    },
    {
      step: 4,
      task: "Проверить пустые разделы",
      detail: "После шагов 1–2 прогнать карточку химии: «Лекции» > 0, «Материалы» > 0, «Практика → Химия» без дубля «Тренажёры» (B-147).",
      acceptance: "на карточке химии нет раздела с 0 при наличии контента в БД",
    },
  ];

  const report = {
    generated_at: new Date().toISOString(),
    subject_slug: CHEM_SLUG,
    db,
    repo: Object.fromEntries(
      Object.entries(repo).map(([key, value]) => [
        key,
        { dir: value.dir, files: value.files, items: value.items ?? undefined, chars: value.chars },
      ]),
    ),
    totals: {
      portal_text_chars: portalTextChars,
      db_lectures_published_for_subject_slug: publishedLecturesForSubjectSlug,
      db_lectures_published_other_slug: orphanLectures.reduce((s, r) => s + num(r.published), 0),
      db_materials_published: materialsPublished,
      repo_lecture_md_files: repo.lectureFiles.files,
    },
    findings,
    plan,
  };

  console.log("У-271 · опись контента химии (chemistry_organic_physical)");
  console.log("  БД:");
  console.log(`    строка предмета: ${db.subjects.map((s) => `${s.slug} (is_active=${s.is_active})`).join(", ") || "нет"}`);
  for (const row of db.lectures) {
    console.log(`    лекции [${row.subject_slug}]: всего ${row.total}, опубликовано ${row.published}, ${row.chars} знаков`);
  }
  console.log(`    материалы: ${JSON.stringify(db.materials_total || {})}`);
  console.log(`    вопросы: ${JSON.stringify(db.questions || {})}, экзаменационные: ${JSON.stringify(db.exam_questions || {})}`);
  console.log("  Репозиторий:");
  console.log(`    .md-лекции: ${repo.lectureFiles.files} файлов, ${repo.lectureFiles.chars} знаков`);
  console.log(`    знания/портал: ${repo.knowledgePortal.files} файлов, ${repo.knowledgePortal.items} фрагментов, ${repo.knowledgePortal.chars} знаков`);
  console.log(`    конспекты портала: ${repo.portalSummaries.files} файлов, ${repo.portalSummaries.items} материалов, ${repo.portalSummaries.chars} знаков`);
  console.log(`    архив заданий: ${repo.portalArchiveTasks.files} файлов, ${repo.portalArchiveTasks.items} вопросов, ${repo.portalArchiveTasks.chars} знаков`);
  console.log(`    тематические задания: ${repo.portalTopicTasks.files} файлов, ${repo.portalTopicTasks.items} вопросов, ${repo.portalTopicTasks.chars} знаков`);
  console.log("  Находки:");
  for (const f of findings) console.log(`    [${f.code}] ${f.text}`);
  console.log("  План:");
  for (const p of plan) console.log(`    ${p.step}. ${p.task} → ${p.acceptance}`);

  if (args.json) {
    const out = path.resolve(ROOT, args.json);
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, JSON.stringify(report, null, 2) + "\n", "utf8");
    console.log(`  отчёт: ${args.json} (${(await stat(out)).size} байт)`);
  }
}

main().catch((error) => {
  console.error("chem-content-inventory:", error.message || error);
  process.exitCode = 1;
});
