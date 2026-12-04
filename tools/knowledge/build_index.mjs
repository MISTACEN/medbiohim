#!/usr/bin/env node
/**
 * Сборка индекса знаний по материалам сайта (спека — docs/KNOWLEDGE-INDEX.md).
 *
 *   node tools/knowledge/build_index.mjs            # пересобрать public/content/knowledge
 *   node tools/knowledge/build_index.mjs --check     # сравнить с диском, ничего не писать (exit 1 при расхождении)
 *   node tools/knowledge/build_index.mjs --stats     # только отчёт по текущим источникам, без записи
 *
 * Источники — только существующий текст:
 *   public/content/lectures/<subject>/**.md   (frontmatter + markdown лекции)
 *   docs/physiology-explanations/*.md         (эталоны коллоквиума по вопросам)
 * Ничего не дописываем: чанк — это кусок файла, а не пересказ.
 *
 * Идемпотентность: в манифесте лежат sha256 входов, порядок обхода и сериализация
 * детерминированы, отметок времени нет. Повторный прогон на тех же файлах даёт
 * байт-в-байт те же шарды и манифест (это же проверяет `--check`).
 */

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  LECTURES_DIR,
  EXPLANATIONS_DIR,
  SECTIONS,
  SECTION_BY_ID,
  colloquiumUrl,
  explanationSection,
  lectureUrl,
  parseColloquium,
  sectionForTopic,
} from "./lib/sources.mjs";
import {
  chunkText,
  MAX_CHUNK,
  prepareBody,
  splitFrontmatter,
  splitLongBlock,
} from "./lib/text.mjs";
import { SHARD_LIMIT_BYTES, dedupeChunks, packShard, serializeShard } from "./lib/pack.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT_DIR = path.join(REPO, "public", "content", "knowledge");
const MANIFEST_FILE = "manifest.json";
const SUBJECT_ORDER = ["physiology", "histology", "chemistry"];
const COLLOQUIUM_KIND = "colloquium";

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");
const kb = (bytes) => Math.round(bytes / 1000);
const mb = (bytes) => (bytes / 1e6).toFixed(1).replace(".", ",");

function readText(rel) {
  return readFileSync(path.join(REPO, rel), "utf8");
}

function listFiles(relDir, filter) {
  const abs = path.join(REPO, relDir);
  if (!existsSync(abs)) return [];
  const out = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(path.join(dir, entry.name), rel);
      else if (!filter || filter(entry.name)) out.push(rel);
    }
  };
  walk(abs, "");
  return out.map((rel) => `${relDir}/${rel}`);
}

/** Раздел, к которому относится шард: у physiology — тематический, у прочих — «Лекции». */
function sectionDefinition(subject, sectionId) {
  if (subject === "physiology") {
    return SECTION_BY_ID.get(sectionId) ?? { id: sectionId, title: sectionId, appSection: "" };
  }
  return { id: sectionId, title: "Лекции", appSection: "" };
}

function buildLectures(manifestInputs, counters) {
  const buckets = new Map();
  const sources = [];
  const subjects = new Set();

  for (const file of listFiles(LECTURES_DIR, (name) => name.endsWith(".md"))) {
    const subject = file.split("/")[3];
    const name = path.basename(file, ".md");
    const raw = readFileSync(path.join(REPO, file));
    manifestInputs[file] = { sha256: sha256(raw), bytes: raw.length };
    subjects.add(subject);

    const { meta, body } = splitFrontmatter(raw.toString("utf8"));
    const prepared = prepareBody(body);
    const chunks = chunkText(prepared.text);

    counters.imagesDropped += prepared.dropped.image;
    counters.quizzesDropped += prepared.dropped.quiz;
    if (!chunks.length) {
      counters.emptySources.push(file);
      continue;
    }

    const sectionId = subject === "physiology" ? sectionForTopic(meta.topic) : "lectures";
    const title = String(meta.title || name).trim();
    const fileUrl = subject === "physiology" ? lectureUrl(meta) : `/lectures/${encodeURIComponent(String(meta.id || name))}`;
    const source = { kind: "lecture", title, file, url: fileUrl };

    const key = `${subject}\u0000${sectionId}`;
    if (!buckets.has(key)) buckets.set(key, []);
    const target = buckets.get(key);

    chunks.forEach((chunk, index) => {
      target.push({
        id: `lec:${subject}/${name}#${index + 1}`,
        subject,
        section: sectionId,
        source,
        text: chunk.text,
      });
    });

    sources.push({
      subject,
      section: sectionId,
      kind: "lecture",
      file,
      title,
      url: fileUrl,
      chunks: chunks.length,
      chars: prepared.text.length,
    });
  }

  return { buckets, sources, subjects: [...subjects].sort() };
}

function buildColloquium(manifestInputs, counters) {
  const buckets = new Map();
  const sources = [];

  for (const file of listFiles(EXPLANATIONS_DIR, (name) => name.endsWith(".md"))) {
    const fileName = path.basename(file);
    const sectionId = explanationSection(fileName);
    if (!sectionId) {
      counters.unmappedSources.push(file);
      continue;
    }
    const raw = readFileSync(path.join(REPO, file));
    manifestInputs[file] = { sha256: sha256(raw), bytes: raw.length };

    const parsed = parseColloquium(raw.toString("utf8"));
    const section = SECTION_BY_ID.get(sectionId);
    const title = `Коллоквиум · ${section.title}`;
    const url = colloquiumUrl(sectionId);
    const source = { kind: COLLOQUIUM_KIND, title, file, url };

    const key = `physiology\u0000${sectionId}`;
    if (!buckets.has(key)) buckets.set(key, []);
    const target = buckets.get(key);

    let children = 0;
    // В методичке номера тестов иногда повторяются (два вопроса с номером 189
    // в одном банке). Второй получает суффикс -2, чтобы id оставался ключом.
    const usedIds = new Set();
    const uniqueId = (candidate) => {
      if (!usedIds.has(candidate)) {
        usedIds.add(candidate);
        return candidate;
      }
      counters.duplicateQuestionIds += 1;
      let suffix = 2;
      while (usedIds.has(`${candidate}-${suffix}`)) suffix += 1;
      const next = `${candidate}-${suffix}`;
      usedIds.add(next);
      return next;
    };

    for (const item of parsed.items) {
      const baseId = uniqueId(`coll:${sectionId}:${item.qid}`);
      if (item.text.length <= MAX_CHUNK) {
        target.push({ id: baseId, subject: "physiology", section: sectionId, source, text: item.text });
        children += 1;
        continue;
      }
      // Длинный эталон (таблица, разбор на несколько абзацев) режем, но id
      // остаётся узнаваемым: вопрос → `#1`, продолжение → `#2`.
      splitLongBlock(item.text, MAX_CHUNK).forEach((piece, index) => {
        const suffix = index === 0 ? "" : `#${index + 1}`;
        target.push({
          id: `${baseId}${suffix}`,
          subject: "physiology",
          section: sectionId,
          source,
          text: piece,
        });
        children += 1;
      });
      counters.splitQuestions += 1;
    }

    sources.push({
      subject: "physiology",
      section: sectionId,
      kind: COLLOQUIUM_KIND,
      file,
      title,
      url,
      chunks: children,
      chars: parsed.items.reduce((sum, item) => sum + item.text.length, 0),
      questions: parsed.items.length,
      preamble: parsed.funnel.preambleLines,
    });
  }

  return { buckets, sources };
}

function collectNotIndexed(manifestInputs) {
  const groups = [];
  const addGroup = (group, pattern, files, reason) => {
    if (!files.length) return;
    groups.push({
      group,
      pattern,
      count: files.length,
      bytes: files.reduce((sum, file) => sum + statSync(path.join(REPO, file)).size, 0),
      reason,
    });
  };

  const explanationFiles = listFiles(EXPLANATIONS_DIR);
  addGroup(
    EXPLANATIONS_DIR,
    "*.docx",
    explanationFiles.filter((file) => file.endsWith(".docx")),
    "бинарный DOCX: текст не извлечён; markdown-версия того же материала лежит рядом"
  );

  const portalFiles = listFiles("public/content/portals", (name) => !name.endsWith(".md"));
  addGroup(
    "public/content/portals",
    "*.json",
    portalFiles.filter((file) => file.endsWith(".json")),
    "архивные конспекты в JSON: не markdown-источник, в индекс не идут"
  );

  const strayLectures = listFiles(LECTURES_DIR, (name) => !name.endsWith(".md"));
  addGroup(LECTURES_DIR, "*", strayLectures, "не markdown: текстового слоя нет");

  return groups;
}

function serializeManifest(manifest) {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/**
 * Собирает все выходные файлы в памяти. Ничего не пишет.
 * `files` — Map<путь относительно public/content/knowledge, текст>.
 */
export function buildIndex() {
  const manifestInputs = {};
  const counters = {
    imagesDropped: 0,
    quizzesDropped: 0,
    splitQuestions: 0,
    duplicateQuestionIds: 0,
    emptySources: [],
    unmappedSources: [],
  };

  const lectures = buildLectures(manifestInputs, counters);
  const colloquium = buildColloquium(manifestInputs, counters);
  const sources = [...lectures.sources, ...colloquium.sources];

  const subjects = [...new Set([...lectures.subjects, "physiology"])].sort(
    (a, b) => (SUBJECT_ORDER.indexOf(a) + 1 || 99) - (SUBJECT_ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b)
  );

  const files = new Map();
  const manifestSubjects = {};
  const shardReport = [];
  let duplicateChunks = 0;

  for (const subject of subjects) {
    const keys = [...new Set([...lectures.buckets.keys(), ...colloquium.buckets.keys()])]
      .filter((key) => key.startsWith(`${subject}\u0000`))
      .sort((a, b) => {
        const orderFor = (key) => {
          const id = key.split("\u0000")[1];
          const index = SECTIONS.findIndex((section) => section.id === id);
          return index === -1 ? SECTIONS.length : index;
        };
        return orderFor(a) - orderFor(b) || a.localeCompare(b);
      });

    const subjectShards = [];
    let subjectChunks = 0;
    let subjectBytes = 0;

    for (const key of keys) {
      const [, sectionId] = key.split("\u0000");
      const chunks = [...(lectures.buckets.get(key) ?? []), ...(colloquium.buckets.get(key) ?? [])];
      if (!chunks.length) continue;

      const deduped = dedupeChunks(chunks);
      duplicateChunks += deduped.dropped;

      const section = sectionDefinition(subject, sectionId);
      const parts = packShard(deduped.chunks, section, SHARD_LIMIT_BYTES);
      for (const part of parts) {
        const rel = `${subject}/${part.id}.json`;
        files.set(rel, serializeShard(part.chunks));
        subjectShards.push({ id: part.id, title: part.title, file: rel, bytes: part.bytes, chunks: part.chunks.length });
        subjectChunks += part.chunks.length;
        subjectBytes += part.bytes;
        shardReport.push({
          subject,
          sectionId,
          sectionTitle: section.title,
          id: part.id,
          file: rel,
          bytes: part.bytes,
          chunks: part.chunks.length,
          sources: sources.filter((source) => source.subject === subject && source.section === sectionId).length,
          chars: part.chunks.reduce((sum, chunk) => sum + chunk.text.length, 0),
        });
      }
    }

    manifestSubjects[subject] = { chunks: subjectChunks, bytes: subjectBytes, shards: subjectShards };
  }

  // Инвариант: id уникален во всём индексе. Лучше упасть на сборке, чем отдать
  // в поиск два разных фрагмента с одним id (кэш и чипы поедут).
  const seenIds = new Set();
  for (const [rel, text] of files) {
    if (!rel.endsWith(".json")) continue;
    for (const chunk of JSON.parse(text).chunks) {
      if (seenIds.has(chunk.id)) throw new Error(`дубль id в индексе: ${chunk.id} (${rel})`);
      seenIds.add(chunk.id);
    }
  }

  const notIndexed = collectNotIndexed(manifestInputs);
  const totalChunks = Object.values(manifestSubjects).reduce((sum, subject) => sum + subject.chunks, 0);
  const totalBytes = [...files.values()].reduce((sum, text) => sum + Buffer.byteLength(text, "utf8"), 0);

  const manifest = {
    version: 1,
    generator: "tools/knowledge/build_index.mjs",
    sourcesCount: sources.length,
    stats: {
      chunks: totalChunks,
      shards: [...files.keys()].length,
      bytes: totalBytes,
      lectures: sources.filter((source) => source.kind === "lecture").length,
      colloquiumFiles: sources.filter((source) => source.kind === COLLOQUIUM_KIND).length,
      duplicatesRemoved: duplicateChunks,
      imagesReplacedByCaption: counters.imagesDropped,
      quizzesSkipped: counters.quizzesDropped,
      longQuestionsSplit: counters.splitQuestions,
      duplicateQuestionIds: counters.duplicateQuestionIds,
    },
    notIndexed,
    inputs: Object.fromEntries(Object.entries(manifestInputs).sort(([a], [b]) => a.localeCompare(b))),
    subjects: manifestSubjects,
  };

  files.set(MANIFEST_FILE, serializeManifest(manifest));

  return { files, manifest, sources, shardReport, counters };
}

function writeOutputs(files) {
  mkdirSync(OUT_DIR, { recursive: true });
  for (const [rel, text] of files) {
    const abs = path.join(OUT_DIR, rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, text, "utf8");
  }
  // Удаляем шарды, которых больше нет в манифесте (раздел переименован/удалён).
  const expected = new Set(files.keys());
  const stale = listFiles("public/content/knowledge").map((file) => file.replace("public/content/knowledge/", ""));
  for (const rel of stale) {
    if (expected.has(rel)) continue;
    if (!rel.endsWith(".json")) continue;
    rmSync(path.join(OUT_DIR, rel), { force: true });
    console.log(`удалён лишний файл: ${rel}`);
  }
}

function checkOutputs(files) {
  const problems = [];
  const expected = new Set(files.keys());
  for (const [rel, text] of files) {
    const abs = path.join(OUT_DIR, rel);
    if (!existsSync(abs)) {
      problems.push(`нет файла: ${rel}`);
      continue;
    }
    const disk = readFileSync(abs, "utf8");
    if (disk !== text) {
      problems.push(`устарел: ${rel} (${disk.length} -> ${text.length} знаков)`);
    }
  }
  for (const rel of listFiles("public/content/knowledge").map((file) => file.replace("public/content/knowledge/", ""))) {
    if (!expected.has(rel) && rel.endsWith(".json")) problems.push(`лишний файл: ${rel}`);
  }
  if (problems.length) {
    console.error("--check: индекс устарел, пересоберите `node tools/knowledge/build_index.mjs`");
    for (const problem of problems.slice(0, 20)) console.error(`  ${problem}`);
    if (problems.length > 20) console.error(`  … и ещё ${problems.length - 20}`);
    return false;
  }
  console.log(`--check: индекс актуален (${files.size} файлов, ${[...files.values()].reduce((sum, text) => sum + Buffer.byteLength(text, "utf8"), 0)} байт)`);
  return true;
}

function printReport({ manifest, sources, shardReport, counters }) {
  const lectureSources = sources.filter((source) => source.kind === "lecture");
  const lectureBytes = lectureSources.reduce((sum, source) => sum + (manifest.inputs[source.file]?.bytes ?? 0), 0);
  const colloquiumSources = sources.filter((source) => source.kind === COLLOQUIUM_KIND);
  const colloquiumBytes = colloquiumSources.reduce((sum, source) => sum + (manifest.inputs[source.file]?.bytes ?? 0), 0);

  console.log(
    `MEDBIOHIM knowledge index: ${lectureSources.length} лекций (${mb(lectureBytes)} МБ) + ` +
      `${colloquiumSources.length} эталонов коллоквиума (${mb(colloquiumBytes)} МБ)`
  );
  console.log("");

  let currentSubject = "";
  let currentSection = "";
  for (const row of shardReport) {
    if (row.subject !== currentSubject) {
      currentSubject = row.subject;
      currentSection = "";
      console.log(`${currentSubject}:`);
      console.log("  раздел                         источн.  чанков   знаков   файл                              КБ");
    }
    // «источн.» — только на первой части раздела, чтобы не повторять одно и то же.
    const sourcesLabel = row.sectionId === currentSection ? "" : String(row.sources);
    currentSection = row.sectionId;
    console.log(
      `  ${row.sectionTitle.padEnd(29).slice(0, 29)}  ${sourcesLabel.padStart(7)}  ` +
        `${String(row.chunks).padStart(6)}  ${String(row.chars).padStart(8)}  ` +
        `${row.file.padEnd(32).slice(0, 32)}  ${String(kb(row.bytes)).padStart(5)}`
    );
  }

  const totalChunks = manifest.stats.chunks;
  const totalChars = shardReport.reduce((sum, row) => sum + row.chars, 0);
  console.log("");
  console.log(
    `Итого: ${totalChunks} чанков, ${manifest.stats.shards} шардов, ${totalChars} знаков текста, ` +
      `${mb(manifest.stats.bytes)} МБ JSON`
  );

  console.log("");
  console.log("Не проиндексировано:");
  if (!manifest.notIndexed.length) console.log("  —");
  for (const group of manifest.notIndexed) {
    console.log(`  ${group.group}/${group.pattern} — ${group.count} файлов (${mb(group.bytes)} МБ): ${group.reason}`);
  }
  for (const file of counters.emptySources) console.log(`  ${file}: после чистки не осталось текста`);
  for (const file of counters.unmappedSources) console.log(`  ${file}: раздел коллоквиума не определён`);

  console.log("");
  console.log(
    `Служебные блоки: изображений ${counters.imagesDropped} (осталась подпись), тестов-ссылок ${counters.quizzesDropped} (пропущены), ` +
      `длинных вопросов разрезано ${counters.splitQuestions}, номеров-дублей в методичке ${counters.duplicateQuestionIds}, ` +
      `дублей текста убрано ${manifest.stats.duplicatesRemoved}`
  );
}

function main(argv) {
  const check = argv.includes("--check");
  const statsOnly = argv.includes("--stats");
  const result = buildIndex();

  if (check) {
    const ok = checkOutputs(result.files);
    if (!ok) process.exitCode = 1;
    return;
  }

  printReport(result);
  if (statsOnly) return;

  writeOutputs(result.files);
  console.log("");
  console.log(`Записано в public/content/knowledge: ${result.files.size} файлов`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
