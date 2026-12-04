#!/usr/bin/env node
/**
 * Корпус «Материалов» для knowledge-src (отдельно от tools/knowledge — там индекс лекций).
 *
 *   node tools/knowledge-src/extract_materials.mjs            # пересобрать public/content/knowledge-src/materials
 *   node tools/knowledge-src/extract_materials.mjs --check    # сравнить с диском, ничего не писать (exit 1 при расхождении)
 *   node tools/knowledge-src/extract_materials.mjs --stats    # только отчёт по строкам БД, без записи
 *
 * Источник — public.materials.content_html, БД только читается (BEGIN READ ONLY).
 * Файлов в Storage у материалов нет (у всех 87 строк file_id пустой), поэтому
 * PDF-слой и распаковка DOCX не выполняются: текст берётся из HTML. Строки без
 * HTML и без файла помечаются `missing`, текст не выдумывается.
 *
 * Идемпотентность: порядок строк детерминирован, отметок времени нет, sha256
 * считается по исходному content_html. Повторный прогон на тех же данных даёт
 * байт-в-байт те же файлы.
 */

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT_DIR = path.join(REPO, "public", "content", "knowledge-src", "materials");
const ENV_FILE = path.join(REPO, ".env.local");

export const MIN_CHARS = 100;
export const VERSION = 1;
const KINDS = new Set(["pdf", "docx", "doc", "txt", "md", "lecture", "table", "other"]);
// needs_ocr осмыслен только для документов: у короткой HTML-карточки сканировать нечего.
const DOCUMENT_KINDS = new Set(["pdf", "docx", "doc"]);
const PLACEHOLDER_MARK = "Документ зарегистрирован как канонический источник";

const sha256 = (value) => createHash("sha256").update(value, "utf8").digest("hex");
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/* ------------------------------------------------------------------ env */

export function parseEnv(text) {
  const env = {};
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let value = m[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[m[1]] = value;
  }
  return env;
}

export function readEnv(file = ENV_FILE) {
  if (!existsSync(file)) return {};
  return parseEnv(readFileSync(file, "utf8"));
}

/* -------------------------------------------------------------- html->text */

const ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  mdash: "\u2014", ndash: "\u2013", laquo: "\u00ab", raquo: "\u00bb",
  ldquo: "\u201c", rdquo: "\u201d", lsquo: "\u2018", rsquo: "\u2019",
  hellip: "\u2026", copy: "\u00a9", deg: "\u00b0", plusmn: "\u00b1",
  times: "\u00d7", divide: "\u00f7", frac12: "\u00bd", shy: "", middot: "\u00b7",
  bull: "\u2022", rarr: "\u2192", larr: "\u2190", le: "\u2264", ge: "\u2265",
  ne: "\u2260", mu: "\u00b5", micro: "\u00b5",
};

function safeCodePoint(code) {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return "";
  try {
    return String.fromCodePoint(code);
  } catch {
    return "";
  }
}

export function decodeEntities(text) {
  return String(text || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => safeCodePoint(parseInt(dec, 10)))
    .replace(/&([a-z][a-z0-9]*);/gi, (whole, name) => {
      const key = name.toLowerCase();
      return Object.prototype.hasOwnProperty.call(ENTITIES, key) ? ENTITIES[key] : whole;
    });
}

export function normalizeText(text) {
  return String(text || "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t\f\v]*\t[ \t\f\v]*/g, "\t")
    .replace(/[ \f\v]+/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^(?:\s*\n)+/, "")
    .replace(/\s+$/, "");
}

/**
 * HTML -> простой текст. Абзацы и строки таблиц сохраняются переводами строк,
 * ячейки — табуляцией, списки — маркером «-». Скрипты, стили и комментарии
 * выбрасываются целиком: их содержимое не текст документа.
 */
export function htmlToText(html) {
  let s = String(html || "");
  if (!s.trim()) return "";
  s = s.replace(/<!--[\s\S]*?-->/g, " ");
  s = s.replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ");
  s = s.replace(/<\s*br\s*\/?>/gi, "\n");
  s = s.replace(/<\s*hr\s*\/?>/gi, "\n");
  s = s.replace(/<\/\s*(p|div|section|article|header|footer|blockquote|pre|figure|figcaption|h[1-6])\s*>/gi, "\n\n");
  s = s.replace(/<\s*(p|div|section|article|header|footer|blockquote|pre|figure|figcaption|h[1-6])\b[^>]*>/gi, "\n\n");
  s = s.replace(/<\s*li\b[^>]*>/gi, "\n- ");
  s = s.replace(/<\/\s*li\s*>/gi, "\n");
  s = s.replace(/<\/\s*(ul|ol)\s*>/gi, "\n\n");
  s = s.replace(/<\s*tr\b[^>]*>/gi, "\n");
  s = s.replace(/<\s*(td|th)\b[^>]*>/gi, "");
  s = s.replace(/<\/\s*(td|th)\s*>/gi, "\t");
  s = s.replace(/<[^>]+>/g, "");
  s = decodeEntities(s);
  return normalizeText(s);
}

/* --------------------------------------------------------------- corpus */

export function isPlaceholder(html) {
  const raw = String(html || "");
  return raw.includes(PLACEHOLDER_MARK) && htmlToText(raw).length < 600;
}

export function normalizeRow(row) {
  const kind = String(row.kind || row.type || "other").toLowerCase();
  const html = row.content_html == null ? "" : String(row.content_html);
  const placeholder = isPlaceholder(html);
  const text = placeholder ? "" : htmlToText(html);
  const chars = text.length;
  const hasFile = Boolean(row.object_key || row.file_id);
  let missing = null;
  if (!placeholder && !text) {
    if (!html.trim() && !hasFile) missing = "no_file_no_html";
    else if (!html.trim()) missing = "file_not_downloaded";
    else missing = "empty_html";
  }
  return {
    id: String(row.id || ""),
    title: String(row.title || "").trim() || "(без названия)",
    kind: KINDS.has(kind) ? kind : kind || "other",
    chars,
    needs_ocr: !placeholder && chars < MIN_CHARS && DOCUMENT_KINDS.has(kind),
    short: !placeholder && chars > 0 && chars < MIN_CHARS && !DOCUMENT_KINDS.has(kind),
    placeholder,
    missing,
    sha256: html ? sha256(html) : null,
    text,
  };
}

export function summarize(entries) {
  const summary = { rows: entries.length, with_text: 0, short: 0, placeholders: 0, needs_ocr: 0, missing: 0, chars: 0 };
  for (const e of entries) {
    if (e.placeholder) summary.placeholders += 1;
    else if (e.text) summary.with_text += 1;
    if (e.short) summary.short += 1;
    if (e.needs_ocr) summary.needs_ocr += 1;
    if (e.missing) summary.missing += 1;
    summary.chars += e.chars;
  }
  return summary;
}

export function buildCorpus(rows) {
  const bySubject = new Map();
  for (const row of rows) {
    const subject = String(row.subject_slug || "unassigned");
    if (!bySubject.has(subject)) {
      bySubject.set(subject, { subject, subject_title: String(row.subject_name || "").trim(), rows: [] });
    }
    bySubject.get(subject).rows.push(row);
  }

  const files = new Map();
  for (const [subject, group] of [...bySubject.entries()].sort((a, b) => cmp(a[0], b[0]))) {
    const entries = group.rows
      .map(normalizeRow)
      .sort((a, b) => cmp(a.kind, b.kind) || cmp(a.title, b.title) || cmp(a.id, b.id));
    const payload = {
      version: VERSION,
      subject,
      subject_title: group.subject_title,
      source: "public.materials.content_html",
      min_chars: MIN_CHARS,
      summary: summarize(entries),
      files: entries,
    };
    files.set(`${subject}.json`, JSON.stringify(payload, null, 2) + "\n");
  }
  return { files, groups: bySubject };
}

/* --------------------------------------------------------------- database */

export async function fetchRows(env) {
  const url = env.DB_URL || env.DATABASE_URL;
  if (!url) throw new Error("DB_URL отсутствует в .env.local — читать materials нечем");
  const { createRequire } = await import("node:module");
  const require = createRequire(path.join(REPO, "package.json"));
  const pg = require("pg");
  const connectionString = String(url).replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
  const client = new pg.Client({
    connectionString: connectionString + (connectionString.includes("?") ? "&" : "?") + "sslmode=no-verify",
    application_name: "knowledge-src-extract",
    statement_timeout: 60000,
  });
  await client.connect();
  try {
    await client.query("BEGIN TRANSACTION READ ONLY");
    await client.query("SET LOCAL statement_timeout = '60s'");
    const { rows } = await client.query(`
      select m.id,
             m.type::text        as kind,
             m.title,
             m.content_html,
             m.file_id,
             m.is_published,
             s.slug              as subject_slug,
             s.name              as subject_name,
             f.object_key,
             f.mime_type
        from public.materials m
        left join public.subjects s on s.id = m.subject_id
        left join public.files f    on f.id = m.file_id
       order by s.slug nulls last, m.type::text, m.title, m.id
    `);
    await client.query("COMMIT");
    return rows;
  } finally {
    await client.end();
  }
}

/* ------------------------------------------------------------------ write */

export function writeCorpus(files, { dryRun = false } = {}) {
  const changed = [];
  if (!dryRun) mkdirSync(OUT_DIR, { recursive: true });
  for (const [name, content] of [...files.entries()].sort((a, b) => cmp(a[0], b[0]))) {
    const abs = path.join(OUT_DIR, name);
    const prev = existsSync(abs) ? readFileSync(abs, "utf8") : null;
    if (prev === content) continue;
    changed.push(name);
    if (!dryRun) writeFileSync(abs, content, "utf8");
  }
  return changed;
}

export function checkCorpus(files, outDir = OUT_DIR) {
  const problems = [];
  for (const [name, content] of [...files.entries()].sort((a, b) => cmp(a[0], b[0]))) {
    const abs = path.join(outDir, name);
    if (!existsSync(abs)) {
      problems.push({ name, kind: "missing-file", detail: "файла нет — запусти без --check" });
      continue;
    }
    const disk = readFileSync(abs, "utf8");
    if (disk === content) continue;
    const diff = { name, kind: "stale", detail: "файл на диске расходится с БД", added: [], removed: [], changed: [] };
    try {
      const a = JSON.parse(disk);
      const b = JSON.parse(content);
      const prevIds = new Set((a.files || []).map((f) => f.id));
      const nextIds = new Set((b.files || []).map((f) => f.id));
      diff.removed = [...prevIds].filter((id) => !nextIds.has(id));
      diff.added = [...nextIds].filter((id) => !prevIds.has(id));
      for (const f of b.files || []) {
        const prev = (a.files || []).find((p) => p.id === f.id);
        if (prev && prev.sha256 !== f.sha256) diff.changed.push(f.id);
      }
    } catch {
      diff.detail = "файл на диске не разбирается как JSON";
    }
    problems.push(diff);
  }
  if (existsSync(outDir)) {
    for (const name of readdirSync(outDir).sort()) {
      if (!files.has(name)) problems.push({ name, kind: "orphan", detail: "файла нет в пересборке" });
    }
  }
  return problems;
}

/* ------------------------------------------------------------------- cli */

export function formatStats(rows) {
  const groups = new Map();
  for (const row of rows) {
    const kind = String(row.kind || "other");
    if (!groups.has(kind)) groups.set(kind, { rows: 0, with_text: 0, short: 0, placeholders: 0, needs_ocr: 0, chars: 0 });
    const g = groups.get(kind);
    const e = normalizeRow(row);
    g.rows += 1;
    if (e.placeholder) g.placeholders += 1;
    else if (e.text) g.with_text += 1;
    if (e.short) g.short += 1;
    if (e.needs_ocr) g.needs_ocr += 1;
    g.chars += e.chars;
  }
  const order = ["pdf", "docx", "doc", "txt", "md", "table", "other", "lecture"];
  const keys = [...groups.keys()].sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || cmp(a, b);
  });
  const pad = (v, n) => String(v).padStart(n);
  const lines = [
    "тип       — строк — с текстом — заглушек — needs_ocr — знаков",
    "--------------------------------------------------------------",
  ];
  const total = { rows: 0, with_text: 0, short: 0, placeholders: 0, needs_ocr: 0, chars: 0 };
  for (const k of keys) {
    const g = groups.get(k);
    lines.push(
      `${k.padEnd(9)} — ${pad(g.rows, 5)} — ${pad(g.with_text, 9)} — ${pad(g.placeholders, 8)} — ${pad(g.needs_ocr, 9)} — ${pad(g.chars, 7)}`,
    );
    for (const f of Object.keys(total)) total[f] += g[f];
  }
  lines.push("--------------------------------------------------------------");
  lines.push(
    `${"итого".padEnd(9)} — ${pad(total.rows, 5)} — ${pad(total.with_text, 9)} — ${pad(total.placeholders, 8)} — ${pad(total.needs_ocr, 9)} — ${pad(total.chars, 7)}`,
  );
  return lines.join("\n");
}

function parseArgs(argv) {
  const flags = new Set(argv.slice(2));
  for (const f of flags) if (f !== "--check" && f !== "--stats") throw new Error(`неизвестный флаг: ${f}`);
  return { check: flags.has("--check"), stats: flags.has("--stats") };
}

async function main() {
  const { check, stats } = parseArgs(process.argv);
  const rows = await fetchRows(readEnv());
  if (!rows.length) {
    console.error("public.materials пуста — нечего извлекать");
    process.exitCode = 1;
    return;
  }

  if (stats) {
    console.log(formatStats(rows));
    const gaps = rows.map((row) => ({ row, e: normalizeRow(row) })).filter(({ e }) => e.missing);
    if (gaps.length) {
      console.log("\nбез текста:");
      for (const { row, e } of gaps) {
        console.log(`  [${row.kind}] ${row.title} — ${e.missing}; file_id: ${row.file_id ? "есть" : "нет"}`);
      }
    }
    return;
  }

  const { files, groups } = buildCorpus(rows);

  if (check) {
    const problems = checkCorpus(files);
    for (const p of problems) {
      console.error(`--check: ${p.name} — ${p.detail}`);
      for (const id of p.removed || []) console.error(`  - удалён ${id}`);
      for (const id of p.added || []) console.error(`  + добавлен ${id}`);
      for (const id of p.changed || []) console.error(`  ~ изменён ${id}`);
    }
    if (problems.length) {
      console.error(`--check: расхождений ${problems.length} — пересобери без --check`);
      process.exitCode = 1;
      return;
    }
    console.log(`--check: ок — ${files.size} файл(ов), ${groups.size} предмет(ов), диск совпадает с БД`);
    return;
  }

  const changed = writeCorpus(files);
  console.log(formatStats(rows));
  console.log(`\nпредметы: ${[...groups.values()].map((g) => `${g.subject} — ${g.rows.length}`).join(", ")}`);
  console.log(changed.length ? `записано: ${changed.join(", ")}` : "изменений нет (файлы актуальны)");
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  main().catch((error) => {
    console.error("extract_materials:", error?.message || error);
    process.exitCode = 2;
  });
}
