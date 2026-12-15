// Read-only collision report before importing legacy lectures/tests into Supabase.
// No writes: only SELECT queries through DB_URL and report files in docs/.
//
// Run: node tools/content/plan_legacy_import.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT_JSON = path.join(REPO, "docs/CONTENT-IMPORT-PLAN-2026-12-15.json");
const OUT_MD = OUT_JSON.replace(/\.json$/i, ".md");

try {
  process.loadEnvFile(path.join(REPO, ".env.local"));
} catch {
  /* env may be provided by the shell */
}

const norm = (value) => String(value ?? "")
  .normalize("NFC")
  .toLowerCase()
  .replace(/ё/g, "е")
  .replace(/<[^>]+>/g, " ")
  .replace(/\s+/g, " ")
  .trim();

const fingerprint = (subjectId, text, answer) => `${subjectId || ""}|${norm(text)}|${norm(answer)}`;

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(REPO, rel), "utf8"));
}

function listFiles(dir, filter) {
  const full = path.join(REPO, dir);
  if (!fs.existsSync(full)) return [];
  const out = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...listFiles(rel, filter));
    else if (filter(entry.name)) out.push(rel);
  }
  return out.sort();
}

async function loadDbState() {
  const raw = process.env.DB_URL;
  if (!raw) throw new Error("DB_URL is missing in .env.local or environment");
  const pg = (await import("pg")).default;
  const connectionString = raw.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
  const client = new pg.Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
    statement_timeout: 30000,
  });
  await client.connect();
  try {
    const subjects = new Map();
    for (const row of (await client.query("select id, slug, name from public.subjects")).rows) {
      subjects.set(String(row.slug), row);
    }
    const questions = (await client.query(
      "select subject_id, type, text, answer, source_key from public.questions where archived_at is null",
    )).rows;
    const tests = (await client.query(
      "select subject_id, source_key, title, is_published from public.tests",
    )).rows;
    const lectures = (await client.query(
      "select id, subject_slug, title, is_published from public.histology_lectures",
    )).rows;
    return { subjects, questions, tests, lectures };
  } finally {
    await client.end().catch(() => {});
  }
}

function makeIndex(db) {
  const questionBySource = new Set();
  const questionByFingerprint = new Set();
  for (const q of db.questions) {
    if (q.source_key) questionBySource.add(String(q.source_key));
    questionByFingerprint.add(fingerprint(q.subject_id, q.text, q.answer));
  }
  const testBySource = new Set();
  for (const t of db.tests) {
    if (t.source_key) testBySource.add(String(t.source_key));
  }
  const lectureById = new Map();
  const lectureByTitle = new Set();
  for (const l of db.lectures) {
    lectureById.set(String(l.id), l);
    lectureByTitle.add(`${l.subject_slug || ""}|${norm(l.title)}`);
  }
  return { questionBySource, questionByFingerprint, testBySource, lectureById, lectureByTitle };
}

function resolveSubject(db, raw) {
  const slug = String(raw || "").trim().toLowerCase();
  const aliases = {
    chemistry: "chemistry_organic_physical",
    organic_chemistry: "chemistry_organic_physical",
    "химия": "chemistry_organic_physical",
    "физическая химия": "chemistry_organic_physical",
    "органическая химия": "chemistry_organic_physical",
    "неорганическая химия": "inorganic_chemistry",
    "биология": "biology",
    "физиология": "physiology",
    "гистология": "histology",
    "история": "history",
    "математика": "math",
    "физика": "physics",
    latin_english: "latin",
  };
  const target = aliases[slug] || slug;
  return db.subjects.get(target) || null;
}

const SUBJECT_BY_LECTURE_SET = {
  bio: "biology",
  chem: "chemistry_organic_physical",
  "chem-organic": "organic_chemistry",
  phys: "physics",
  math: "math",
  latin: "latin",
  english: "english",
  history: "history",
  hist: "histology",
};

function planMcTests(db, idx) {
  const files = listFiles("public/content/portals", (name) => name.startsWith("mc-") && name !== "mc-index.json" && name.endsWith(".json"));
  const entries = [];
  let totals = { questions: 0, existing_source: 0, existing_content: 0, new: 0, missing_subject: 0 };
  for (const rel of files) {
    const data = readJson(rel);
    const subject = resolveSubject(db, data.subjectId || data.subject_slug || data.subject);
    const subjectId = subject?.id || null;
    const fileId = String(data.id || path.basename(rel, ".json").replace(/^mc-/, ""));
    const rows = Array.isArray(data.questions) ? data.questions : [];
    const counts = { questions: rows.length, existing_source: 0, existing_content: 0, new: 0, missing_subject: 0 };
    for (const [rowIndex, q] of rows.entries()) {
      const qid = String(q.id ?? rowIndex + 1);
      const sourceKey = `portal_mc:${fileId}:${qid}`;
      const answer = typeof q.correct === "number" && Array.isArray(q.options)
        ? q.options[q.correct]
        : (q.answer ?? "");
      const fp = fingerprint(subjectId, q.text, answer);
      if (idx.questionBySource.has(sourceKey)) counts.existing_source += 1;
      else if (subjectId && idx.questionByFingerprint.has(fp)) counts.existing_content += 1;
      else if (!subjectId) counts.missing_subject += 1;
      else counts.new += 1;
    }
    totals.questions += counts.questions;
    totals.existing_source += counts.existing_source;
    totals.existing_content += counts.existing_content;
    totals.new += counts.new;
    totals.missing_subject += counts.missing_subject || 0;
    entries.push({
      source: rel,
      file_id: fileId,
      title: data.title || "",
      subject_slug: subject?.slug || null,
      subject_id: subjectId,
      ...counts,
      missing_subject: counts.missing_subject || 0,
    });
  }
  return { kind: "legacy-mc-tests", target: "tests/questions/test_questions", totals, entries };
}

function planTicketBanks(db, idx) {
  const files = listFiles("public/content/portals/ticket-banks", (name) => name.endsWith(".json") && name !== "index.json");
  const entries = [];
  const totals = { questions: 0, existing_source: 0, existing_content: 0, new: 0, missing_subject: 0 };
  for (const rel of files) {
    const data = readJson(rel);
    const slug = data.subject_slug || path.basename(rel, ".json");
    const subject = resolveSubject(db, slug);
    const subjectId = subject?.id || null;
    const rows = Array.isArray(data.items) ? data.items : [];
    const counts = { questions: rows.length, existing_source: 0, existing_content: 0, new: 0, missing_subject: 0 };
    for (const item of rows) {
      const sourceKey = `legacy_qbs:${slug}:${item.id}`;
      const fp = fingerprint(subjectId, item.text, item.answer);
      if (idx.questionBySource.has(sourceKey)) counts.existing_source += 1;
      else if (subjectId && idx.questionByFingerprint.has(fp)) counts.existing_content += 1;
      else if (!subjectId) counts.missing_subject += 1;
      else counts.new += 1;
    }
    for (const key of Object.keys(totals)) totals[key] += counts[key];
    entries.push({ source: rel, subject_slug: subject?.slug || slug, subject_id: subjectId, ...counts });
  }
  return { kind: "ticket-banks", target: "questions/exam_questions", totals, entries };
}

function planZachetTests(db, idx) {
  const rel = "public/content/physiology/zachet-tests-2026-12-04.json";
  if (!fs.existsSync(path.join(REPO, rel))) return { kind: "physiology-zachet-tests", target: "tests", totals: { tests: 0 }, entries: [] };
  const data = readJson(rel);
  const rows = Array.isArray(data.tests) ? data.tests : [];
  const entries = rows.map((t) => ({
    source: rel,
    title: t.title,
    source_key: t.source_key,
    exists: idx.testBySource.has(String(t.source_key)),
  }));
  const existing = entries.filter((e) => e.exists).length;
  return {
    kind: "physiology-zachet-tests",
    target: "tests",
    totals: { tests: rows.length, existing_source: existing, new: rows.length - existing },
    entries,
  };
}

function planPortalLectures(db, idx) {
  const files = listFiles("public/content/portals", (name) => name.startsWith("lectures-") && name.endsWith(".json"));
  const entries = [];
  const totals = { lectures: 0, existing_id: 0, existing_title: 0, new: 0 };
  for (const rel of files) {
    const data = readJson(rel);
    const setId = path.basename(rel, ".json").replace(/^lectures-/, "");
    const subjectSlug = SUBJECT_BY_LECTURE_SET[setId] || null;
    const rows = Array.isArray(data.items) ? data.items : Array.isArray(data.lectures) ? data.lectures : [];
    const counts = { lectures: rows.length, existing_id: 0, existing_title: 0, new: 0 };
    for (const item of rows) {
      const id = String(item.id || "");
      const titleKey = `${subjectSlug || ""}|${norm(item.title)}`;
      if (id && idx.lectureById.has(id)) counts.existing_id += 1;
      else if (idx.lectureByTitle.has(titleKey)) counts.existing_title += 1;
      else counts.new += 1;
    }
    for (const key of Object.keys(totals)) totals[key] += counts[key];
    entries.push({ source: rel, set_id: setId, subject_slug: subjectSlug, ...counts });
  }
  return { kind: "portal-lectures", target: "histology_lectures", totals, entries };
}

function planMarkdownLectures(db, idx) {
  const files = listFiles("public/content/lectures", (name) => name.endsWith(".md"));
  const entries = [];
  const totals = { lectures: 0, existing_id: 0, existing_title: 0, new: 0 };
  for (const rel of files) {
    const raw = fs.readFileSync(path.join(REPO, rel), "utf8").replace(/\r\n/g, "\n");
    const m = /^---\n([\s\S]*?)\n---\n/.exec(raw);
    const meta = {};
    if (m) {
      for (const line of m[1].split("\n")) {
        const kv = /^([a-z_]+):\s*(.*)$/.exec(line.trim());
        if (kv) meta[kv[1]] = kv[2];
      }
    }
    const subjectSlug = rel.includes("/histology/") ? "histology" : rel.includes("/chemistry/") ? "chemistry_organic_physical" : rel.includes("/physiology/") ? "physiology" : null;
    const id = meta.id || path.basename(rel, ".md");
    const titleKey = `${subjectSlug || ""}|${norm(meta.title)}`;
    const existingId = idx.lectureById.has(id);
    const existingTitle = !existingId && idx.lectureByTitle.has(titleKey);
    totals.lectures += 1;
    if (existingId) totals.existing_id += 1;
    else if (existingTitle) totals.existing_title += 1;
    else totals.new += 1;
    entries.push({
      source: rel,
      id,
      title: meta.title || "",
      subject_slug: subjectSlug,
      existing_id: existingId,
      existing_title: existingTitle,
    });
  }
  return { kind: "markdown-lectures", target: "histology_lectures", totals, entries };
}

async function main() {
  const db = await loadDbState();
  const idx = makeIndex(db);
  const sections = [
    planMcTests(db, idx),
    planTicketBanks(db, idx),
    planZachetTests(db, idx),
    planPortalLectures(db, idx),
    planMarkdownLectures(db, idx),
  ];
  const report = {
    generated_at: new Date().toISOString(),
    note: "Read-only collision report. Existing source_key is idempotent skip; existing content is a duplicate candidate; new is safe to insert after approval.",
    db_baseline: {
      subjects: db.subjects.size,
      questions: db.questions.length,
      tests: db.tests.length,
      lectures: db.lectures.length,
    },
    sections,
  };
  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2) + "\n");

  const lines = [
    "# План импорта legacy-лекций, тестов и билетов",
    "",
    `Сгенерировано: ${report.generated_at}. Только чтение.`,
    "",
    "`existing_source` — запись с таким `source_key` уже есть, повторный импорт её пропустит. `existing_content` — совпадает текст/ответ с другой записью, нужен ручной разбор дубля. `new` — можно добавлять после разрешения.",
    "",
  ];
  for (const section of sections) {
    lines.push(`## ${section.kind} → ${section.target}`, "", "```json", JSON.stringify(section.totals, null, 2), "```", "");
    const rows = section.entries;
    if (rows.length && section.kind === "legacy-mc-tests") {
      lines.push("| Файл | Предмет | Вопросов | Уже есть | Дубль текста | Новых |");
      lines.push("| --- | --- | ---: | ---: | ---: | ---: |");
      for (const r of rows.filter((x) => x.new > 0 || x.existing_content > 0 || x.missing_subject > 0)) {
        lines.push(`| ${r.source.split("/").pop()} | ${r.subject_slug || "НЕ НАЙДЕН"} | ${r.questions} | ${r.existing_source} | ${r.existing_content} | ${r.new} |`);
      }
      lines.push("");
    } else if (rows.length) {
      lines.push("| Источник | Всего | Уже есть | Совпадает по названию/тексту | Новых |");
      lines.push("| --- | ---: | ---: | ---: | ---: |");
      for (const r of rows) {
        const existing = r.existing_source ?? r.existing_id ?? (r.exists ? 1 : 0);
        const same = r.existing_content ?? r.existing_title ?? 0;
        const fresh = r.new ?? (r.exists ? 0 : 1);
        lines.push(`| ${r.source.split("/").pop()} | ${r.questions ?? r.lectures ?? r.tests ?? 1} | ${existing ?? 0} | ${same} | ${fresh} |`);
      }
      lines.push("");
    }
  }
  fs.writeFileSync(OUT_MD, lines.join("\n"));

  for (const section of sections) {
    console.log(`${section.kind}: ${JSON.stringify(section.totals)}`);
  }
  console.log(`Отчёт: ${path.relative(REPO, OUT_JSON)} и ${path.relative(REPO, OUT_MD)}`);
}

main().catch((error) => {
  console.error("FAILED:", error instanceof Error ? error.message : error);
  process.exit(1);
});
