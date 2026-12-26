// Read-only inventory of all learning content sources in the repository.
// Default: no network and no writes except the report files.
// --live  additionally reads table counts from Supabase via DB_URL (SELECT only).
//
// Run: node tools/content/inventory_content.mjs [--live] [--out=docs/CONTENT-INVENTORY-2026-12-15.json]

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const LIVE = process.argv.includes("--live");
const outArg = process.argv.find((a) => a.startsWith("--out="));
const OUT_JSON = path.resolve(REPO, outArg ? outArg.slice(6) : "docs/CONTENT-INVENTORY-2026-12-15.json");
const OUT_MD = OUT_JSON.replace(/\.json$/i, ".md");

const RUNTIME_ROOTS = ["seeds/content", "src/data"];
const RAW_ROOTS = ["data", "docs/archive/legacy-php-backend-data"];

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out.sort();
}

const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const relPath = (full) => path.relative(REPO, full).split(path.sep).join("/");

function jsonCount(value) {
  if (Array.isArray(value)) return value.length;
  if (!value || typeof value !== "object") return 0;
  for (const key of ["items", "questions", "tests", "recipes", "rows", "sections", "manuals"]) {
    if (Array.isArray(value[key])) return value[key].length;
  }
  return 0;
}

function classify(rel) {
  if (rel.startsWith("seeds/content/knowledge/") || rel === "seeds/content/lectures-search-index.json") {
    return { category: "derived", target: "rebuild-from-supabase", note: "Поисковый/RAG-индекс, пересобирается из Supabase" };
  }
  if (rel.startsWith("seeds/content/lectures/") && rel.endsWith(".md")) {
    return { category: "ai-corpus", target: "histology_lectures", note: "Markdown-корпус лекций для ИИ" };
  }
  if (rel.startsWith("seeds/content/portals/lectures-")) {
    return { category: "runtime", target: "lectures", note: "Портальные лекции" };
  }
  if (rel.startsWith("seeds/content/portals/mc-") && rel !== "seeds/content/portals/mc-index.json") {
    return { category: "runtime", target: "tests/questions", note: "Legacy MC-тест" };
  }
  if (rel === "seeds/content/portals/mc-index.json") {
    return { category: "runtime", target: "tests/questions", note: "Индекс legacy MC-тестов" };
  }
  if (rel.startsWith("seeds/content/portals/ticket-banks/")) {
    return { category: "runtime", target: "tests/exam_questions", note: "Билетный банк" };
  }
  if (rel.startsWith("seeds/content/physiology/zachet-tests-")) {
    return { category: "runtime", target: "tests/questions", note: "Зачётные тесты физиологии" };
  }
  if (rel.startsWith("seeds/content/physiology/exam-questions-") || rel === "seeds/content/physiology/tickets.json") {
    return { category: "runtime", target: "exam_questions", note: "Экзаменационные вопросы и билеты" };
  }
  if (rel.startsWith("src/data/histology-preparations.json") || rel.startsWith("src/data/preparations-exam-list-")) {
    return { category: "runtime", target: "preparation_guides", note: "Методические карточки препаратов" };
  }
  if (rel.startsWith("seeds/content/portals/") || rel.startsWith("seeds/content/physiology/") ||
      rel.startsWith("seeds/content/histology/") || rel.startsWith("src/data/")) {
    return { category: "runtime", target: "content_collections", note: "Вспомогательный учебный набор" };
  }
  if (rel.startsWith("seeds/content/")) {
    return { category: "runtime", target: "supabase-storage", note: "Медиа и вложения" };
  }
  if (rel.startsWith("docs/archive/legacy-php-backend-data/")) {
    return { category: "legacy-source", target: "archive-only", note: "Legacy JSON (бывший backend/data), не рабочий источник" };
  }
  if (rel.startsWith("data/")) {
    return { category: "raw-source", target: "archive-only", note: "Сырой исходник/рабочие материалы" };
  }
  return { category: "other", target: "review", note: "" };
}

function readEntry(full) {
  const rel = relPath(full);
  const buf = fs.readFileSync(full);
  const entry = {
    path: rel,
    bytes: buf.length,
    sha256: sha256(buf),
    ...classify(rel),
  };
  if (rel.toLowerCase().endsWith(".json")) {
    try {
      const parsed = JSON.parse(buf.toString("utf8"));
      entry.items = jsonCount(parsed);
      entry.json = true;
    } catch {
      entry.json = false;
      entry.parse_error = true;
    }
  } else if (rel.toLowerCase().endsWith(".md")) {
    entry.items = 1;
  }
  return entry;
}

async function liveCounts() {
  try {
    process.loadEnvFile(path.join(REPO, ".env.local"));
  } catch {
    /* .env.local is optional for offline inventory */
  }
  const raw = process.env.DB_URL;
  if (!raw) return { ok: false, reason: "DB_URL not set" };
  let pg;
  try {
    pg = (await import("pg")).default;
  } catch {
    return { ok: false, reason: "pg package not installed" };
  }
  const connectionString = raw.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false }, statement_timeout: 15000 });
  try {
    await client.connect();
    const tables = [
      "histology_lectures", "tests", "questions", "test_questions", "exam_questions",
      "materials", "preparation_guides", "trainer_feed_cards", "site_content",
      "content_sources", "chemistry_master_documents", "content_collections",
    ];
    const existing = await client.query(
      `select table_name from information_schema.tables where table_schema = 'public' and table_name = any($1::text[])`,
      [tables],
    );
    const present = new Set(existing.rows.map((r) => r.table_name));
    const counts = {};
    for (const table of tables) {
      if (!present.has(table)) {
        counts[table] = null;
        continue;
      }
      const res = await client.query(`select count(*)::int as count from public."${table}"`);
      counts[table] = res.rows[0].count;
    }
    let migrations = null;
    try {
      const res = await client.query("select count(*)::int as count, max(version) as latest from supabase_migrations.schema_migrations");
      migrations = { count: res.rows[0].count, latest: res.rows[0].latest };
    } catch {
      migrations = null;
    }
    return { ok: true, tables: counts, migrations };
  } catch (error) {
    // Never print credentials or the connection string.
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  } finally {
    await client.end().catch(() => {});
  }
}

async function main() {
  const entries = [];
  for (const root of [...RUNTIME_ROOTS, ...RAW_ROOTS]) {
    for (const full of walk(path.join(REPO, root))) entries.push(readEntry(full));
  }

  const byHash = new Map();
  for (const entry of entries) {
    if (!byHash.has(entry.sha256)) byHash.set(entry.sha256, []);
    byHash.get(entry.sha256).push(entry.path);
  }
  const byCategoryPath = new Map(entries.map((e) => [e.path, e.category]));
  const duplicateFiles = [...byHash.values()].filter((paths) => paths.length > 1);
  const runtimeDuplicateFiles = duplicateFiles.filter((paths) =>
    paths.some((p) => byCategoryPath.get(p) !== "raw-source"));

  const byCategory = {};
  const byTarget = {};
  for (const entry of entries) {
    const cat = (byCategory[entry.category] ||= { files: 0, bytes: 0, items: 0 });
    cat.files += 1;
    cat.bytes += entry.bytes;
    cat.items += entry.items || 0;
    const tgt = (byTarget[entry.target] ||= { files: 0, bytes: 0, items: 0 });
    tgt.files += 1;
    tgt.bytes += entry.bytes;
    tgt.items += entry.items || 0;
  }

  const report = {
    generated_at: new Date().toISOString(),
    base_commit: fs.existsSync(path.join(REPO, ".git"))
      ? (await import("node:child_process")).execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO, encoding: "utf8" }).trim()
      : null,
    note: "Read-only inventory. Runtime = app content; derived = rebuild from Supabase; raw/legacy = archive only.",
    summary: {
      files: entries.length,
      bytes: entries.reduce((s, e) => s + e.bytes, 0),
      categories: byCategory,
      targets: byTarget,
      duplicate_file_groups: duplicateFiles.length,
      runtime_duplicate_groups: runtimeDuplicateFiles.length,
    },
    duplicate_files: runtimeDuplicateFiles,
    live: LIVE ? await liveCounts() : { ok: false, reason: "run with --live" },
    files: entries,
  };

  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2) + "\n");

  const mb = (n) => (n / 1e6).toFixed(1) + " МБ";
  const lines = [
    "# Инвентаризация учебного контента MEDBIOHIM",
    "",
    `Сгенерировано: ${report.generated_at}. Base commit: \`${report.base_commit}\`.`,
    "",
    "Только чтение. Подробный список файлов, sha256 и число элементов — в JSON рядом с этим файлом.",
    "",
    "## По категориям",
    "",
    "| Категория | Файлов | Объём | Элементов |",
    "| --- | ---: | ---: | ---: |",
    ...Object.entries(byCategory).sort((a, b) => b[1].bytes - a[1].bytes)
      .map(([k, v]) => `| ${k} | ${v.files} | ${mb(v.bytes)} | ${v.items} |`),
    "",
    "## Куда переносить",
    "",
    "| Цель | Файлов | Объём | Элементов |",
    "| --- | ---: | ---: | ---: |",
    ...Object.entries(byTarget).sort((a, b) => b[1].bytes - a[1].bytes)
      .map(([k, v]) => `| ${k} | ${v.files} | ${mb(v.bytes)} | ${v.items} |`),
    "",
    "## Сверка с Supabase",
    "",
    report.live.ok
      ? `Таблицы: ${Object.entries(report.live.tables).map(([k, v]) => `\`${k}\`=${v === null ? "нет" : v}`).join(", ")}.` +
        (report.live.migrations ? ` Миграций: ${report.live.migrations.count}, последняя: \`${report.live.migrations.latest}\`.` : "")
      : `Не выполнена: ${report.live.reason}.`,
    "",
    "## Дубли по sha256",
    "",
    runtimeDuplicateFiles.length
      ? runtimeDuplicateFiles.map((paths) => `- ${paths.map((p) => `\`${p}\``).join(" = ")}`).join("\n") + `\n\nПустые/служебные дубли в сырых OCR-исходниках: ${duplicateFiles.length - runtimeDuplicateFiles.length} групп (не влияют на перенос).`
      : "Точных дублей рабочих файлов не найдено.",
    "",
  ];
  fs.writeFileSync(OUT_MD, lines.join("\n"));

  console.log(`Файлов: ${entries.length}, ${mb(report.summary.bytes)}`);
  console.log(`Категории: ${Object.entries(byCategory).map(([k, v]) => `${k}=${v.files}`).join(", ")}`);
  console.log(`Отчёт: ${relPath(OUT_JSON)} и ${relPath(OUT_MD)}`);
  if (LIVE) console.log(report.live.ok ? `Supabase: ${JSON.stringify(report.live.tables)}` : `Supabase: не проверено (${report.live.reason})`);
}

main().catch((error) => {
  console.error("FAILED:", error instanceof Error ? error.message : error);
  process.exit(1);
});
