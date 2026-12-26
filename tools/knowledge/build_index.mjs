#!/usr/bin/env node
/**
 * Сборка индекса знаний по материалам сайта (спека — docs/KNOWLEDGE-INDEX.md).
 *
 *   node tools/knowledge/build_index.mjs            # пересобрать seeds/content/knowledge
 *   node tools/knowledge/build_index.mjs --check     # сравнить с диском, ничего не писать (exit 1 при расхождении)
 *   node tools/knowledge/build_index.mjs --stats     # только отчёт по текущим источникам, без записи
 *
 * Источники — только существующий текст:
 *   seeds/content/lectures/<subject>/**.md          (frontmatter + markdown лекции)
 *   docs/physiology-explanations/*.md                (эталоны коллоквиума по вопросам)
 *   docs/physiology-explanations/*.docx              (тот же эталон; дубли .md не повторяем)
 *   seeds/content/portals/ (рекурсивно, *.json)     (вопросы с ответами, билеты, шпаргалки, конспекты)
 *   seeds/content/knowledge-src/materials/*.json    (страницы материалов, если корпус собран)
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
  normalizeText,
  prepareBody,
  splitFrontmatter,
  splitLongBlock,
} from "./lib/text.mjs";
import { buildDocxCorpus, listDocxFiles } from "./lib/docx-corpus.mjs";
import { MATERIALS_DIR, buildMaterials } from "./lib/materials.mjs";
import { PORTALS_DIR, buildPortals, portalSectionTitle } from "./lib/portals.mjs";
import { SHARD_LIMIT_BYTES, dedupeChunks, packShard, serializeShard } from "./lib/pack.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT_DIR = path.join(REPO, "seeds", "content", "knowledge");
const MANIFEST_FILE = "manifest.json";
const SUBJECT_ORDER = [
  "physiology",
  "histology",
  "chemistry",
  "inorganic_chemistry",
  "biology",
  "physics",
  "mechanics_electricity",
  "optics",
  "matematicheskiy_analiz",
  "latin",
  "english",
  "history",
];
const COLLOQUIUM_KIND = "colloquium";

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");
// Входы читаем с нормализованными переводами строк: рабочая копия на Windows
// приходит с CRLF, CI — с LF; без нормализации sha256 и текст чанков разъезжаются,
// и `--check` падает только в CI.
const readInput = (rel) => readFileSync(path.join(REPO, rel), "utf8").replace(/\r\n/g, "\n");
const kb = (bytes) => Math.round(bytes / 1000);
const mb = (bytes) => (bytes / 1e6).toFixed(1).replace(".", ",");

function readText(rel) {
  return readFileSync(path.join(REPO, rel), "utf8").replace(/\r\n/g, "\n");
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

/** Раздел, к которому относится шард: у physiology — тематический, у прочих — по виду корпуса. */
function sectionDefinition(subject, sectionId) {
  if (subject === "physiology") {
    return SECTION_BY_ID.get(sectionId) ?? { id: sectionId, title: portalSectionTitle(sectionId), appSection: "" };
  }
  if (sectionId === "lectures") return { id: sectionId, title: "Лекции", appSection: "" };
  if (sectionId === "materials") return { id: sectionId, title: "Материалы", appSection: "" };
  return { id: sectionId, title: portalSectionTitle(sectionId), appSection: "" };
}

function buildLectures(manifestInputs, counters) {
  const buckets = new Map();
  const sources = [];
  const subjects = new Set();

  for (const file of listFiles(LECTURES_DIR, (name) => name.endsWith(".md"))) {
    const subject = file.split("/")[3];
    const name = path.basename(file, ".md");
    const raw = readInput(file);
    manifestInputs[file] = { sha256: sha256(raw), bytes: Buffer.byteLength(raw, "utf8") };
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
    const raw = readInput(file);
    manifestInputs[file] = { sha256: sha256(raw), bytes: Buffer.byteLength(raw, "utf8") };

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

/**
 * Что осталось вне индекса. Считаем по факту, а не по ожиданию: сюда попадает
 * только то, у чего действительно нет текстового слоя или парсера.
 */
function collectNotIndexed(manifestInputs, extra = {}) {
  const groups = [];
  const addGroup = (group, pattern, files, reason) => {
    if (!files.length) return;
    groups.push({
      group,
      pattern,
      count: files.length,
      // Для текстовых файлов считаем байты нормализованного текста, а не размер
      // на диске: Windows-копия с CRLF иначе даёт другие числа, чем CI.
      bytes: files.reduce((sum, file) => {
        const abs = path.join(REPO, file);
        if (/\.(json|md|txt|csv|tsv)$/i.test(file)) {
          return sum + Buffer.byteLength(readFileSync(abs, "utf8").replace(/\r\n/g, "\n"), "utf8");
        }
        return sum + statSync(abs).size;
      }, 0),
      reason,
    });
  };

  // Картинки порталов: подписи лежат в JSON, у самих файлов текста нет.
  const figures = listFiles(`${PORTALS_DIR}/figures`);
  addGroup(`${PORTALS_DIR}/figures`, "*", figures, "изображения: текстового слоя нет (подписи — в JSON портала)");

  // Оглавления банков: там только id, названия и число вопросов.
  addGroup(
    PORTALS_DIR,
    "mc-index.json, ticket-banks/index.json",
    ["mc-index.json", "ticket-banks/index.json"]
      .map((name) => `${PORTALS_DIR}/${name}`)
      .filter((file) => existsSync(path.join(REPO, file))),
    "оглавление банков (id и названия) — ссылки, а не текст"
  );

  // JSON портала, из которого не вышло ни одного чанка.
  addGroup(PORTALS_DIR, "*.json", extra.portalSkipped ?? [], "в JSON нет распознанного текста");

  const strayLectures = listFiles(LECTURES_DIR, (name) => !name.endsWith(".md"));
  addGroup(LECTURES_DIR, "*", strayLectures, "не markdown: текстового слоя нет");

  return groups;
}

function serializeManifest(manifest) {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/**
 * Собирает все выходные файлы в памяти. Ничего не пишет.
 * `files` — Map<путь относительно seeds/content/knowledge, текст>.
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

  // DOCX сверяем с исходным `.md` того же раздела, а не с нарезкой индекса:
  // сравнение с чанками даёт ложные «уникальные» абзацы там, где `.md` просто
  // иначе расставил номера (`**1.**` снят при разборе вопросов). Исходный
  // текст — честная мера: 99,9 % абзацев DOCX в нём уже есть.
  const referenceBySection = new Map();
  for (const file of listFiles(EXPLANATIONS_DIR, (name) => name.endsWith(".md"))) {
    const sectionId = explanationSection(path.basename(file));
    if (sectionId) referenceBySection.set(sectionId, normalizeText(readText(file)));
  }
  const docx = buildDocxCorpus({ repo: REPO, referenceBySection });
  for (const file of listDocxFiles(REPO)) {
    const raw = readInput(file);
    manifestInputs[file] = { sha256: sha256(raw), bytes: Buffer.byteLength(raw, "utf8") };
  }

  const portals = buildPortals({ repo: REPO });
  for (const source of portals.sources) {
    if (manifestInputs[source.file]) continue;
    const raw = readInput(source.file);
    manifestInputs[source.file] = { sha256: sha256(raw), bytes: Buffer.byteLength(raw, "utf8") };
  }

  const materials = buildMaterials({ repo: REPO });
  for (const source of materials.sources) {
    if (manifestInputs[source.file]) continue;
    const raw = readInput(source.file);
    manifestInputs[source.file] = { sha256: sha256(raw), bytes: Buffer.byteLength(raw, "utf8") };
  }

  const bucketMaps = [lectures.buckets, colloquium.buckets, docx.buckets, portals.buckets, materials.buckets];
  const sources = [...lectures.sources, ...colloquium.sources, ...docx.sources, ...portals.sources, ...materials.sources];

  const subjects = [...new Set(["physiology", ...sources.map((source) => source.subject)])].sort(
    (a, b) => (SUBJECT_ORDER.indexOf(a) + 1 || 99) - (SUBJECT_ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b)
  );

  const files = new Map();
  const manifestSubjects = {};
  const shardReport = [];
  let duplicateChunks = 0;

  for (const subject of subjects) {
    const keys = [...new Set(bucketMaps.flatMap((buckets) => [...buckets.keys()]))]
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
      const chunks = bucketMaps.flatMap((buckets) => buckets.get(key) ?? []);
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

  const notIndexed = collectNotIndexed(manifestInputs, { portalSkipped: portals.skipped });
  const totalChunks = Object.values(manifestSubjects).reduce((sum, subject) => sum + subject.chunks, 0);
  const totalBytes = [...files.values()].reduce((sum, text) => sum + Buffer.byteLength(text, "utf8"), 0);

  const isPortal = (source) => source.kind === "portal" || String(source.kind).startsWith("portal-");
  const sumOf = (predicate, field) => sources.filter(predicate).reduce((sum, source) => sum + (source[field] ?? 0), 0);
  const corpora = [
    { corpus: "lectures", files: sources.filter((s) => s.kind === "lecture").length, chunks: sumOf((s) => s.kind === "lecture", "chunks"), chars: sumOf((s) => s.kind === "lecture", "chars") },
    { corpus: "colloquium", files: sources.filter((s) => s.kind === COLLOQUIUM_KIND).length, chunks: sumOf((s) => s.kind === COLLOQUIUM_KIND, "chunks"), chars: sumOf((s) => s.kind === COLLOQUIUM_KIND, "chars") },
    { corpus: "docx", files: docx.counters.files, chunks: docx.counters.chunks, chars: docx.counters.uniqueChars ?? 0 },
    { corpus: "portal", files: portals.counters.files, chunks: sumOf(isPortal, "chunks"), chars: sumOf(isPortal, "chars") },
    { corpus: "material", files: materials.counters.files, chunks: materials.counters.chunks, chars: materials.counters.chars },
  ];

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
      docxFiles: docx.counters.files,
      docxChunks: docx.counters.chunks,
      docxBlocksSkipped: docx.counters.blocksSkipped,
      docxBlocksFiltered: docx.counters.blocksFiltered,
      docxDuplicateFiles: docx.counters.duplicateFiles.length,
      docxCoversSkipped: docx.counters.coverOnly.length,
      portalFiles: portals.counters.files,
      portalQuestions: portals.counters.questions,
      portalTickets: portals.counters.tickets,
      portalCheatChunks: portals.counters.cheatChunks,
      portalLectureChunks: portals.counters.lectureChunks,
      portalTableRows: portals.counters.tableRows,
      portalRecipes: portals.counters.recipes,
      materialPages: materials.counters.pages,
      materialChunks: materials.counters.chunks,
      materialDirReady: materials.counters.dirExists,
    },
    corpora,
    notIndexed,
    inputs: Object.fromEntries(Object.entries(manifestInputs).sort(([a], [b]) => a.localeCompare(b))),
    subjects: manifestSubjects,
  };

  files.set(MANIFEST_FILE, serializeManifest(manifest));

  return {
    files,
    manifest,
    sources,
    shardReport,
    counters: {
      ...counters,
      docx: docx.counters,
      portals: portals.counters,
      materials: materials.counters,
      portalSkipped: portals.skipped,
    },
  };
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
  const stale = listFiles("seeds/content/knowledge").map((file) => file.replace("seeds/content/knowledge/", ""));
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
  for (const rel of listFiles("seeds/content/knowledge").map((file) => file.replace("seeds/content/knowledge/", ""))) {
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
  console.log("Корпуса (файлов / чанков / знаков):");
  for (const row of manifest.corpora) {
    console.log(
      `  ${row.corpus.padEnd(11)} ${String(row.files).padStart(4)} / ${String(row.chunks).padStart(5)} / ${String(row.chars).padStart(8)}`
    );
  }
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
  for (const file of counters.portals?.emptyFiles ?? []) console.log(`  ${file}: JSON без распознанного текста`);
  for (const entry of counters.docx?.duplicateFiles ?? []) {
    console.log(`  ${entry.file}: DOCX дословно повторяет .md (${entry.chars} знаков, ${entry.blocks} блоков) — не дублируем`);
  }
  for (const entry of counters.docx?.coverOnly ?? []) {
    console.log(`  ${entry.file}: уникального текста ${entry.chars} знаков — только титул/оглавление, не индексируем`);
  }
  for (const entry of counters.docx?.unmapped ?? []) console.log(`  ${entry}: раздел DOCX не определён`);
  for (const entry of counters.docx?.errors ?? []) console.log(`  ${entry}`);
  if (!counters.materials?.dirExists) {
    console.log(`  ${counters.materials?.dir ?? MATERIALS_DIR}: корпус материалов ещё не собран (ожидается от knowledge-src)`);
  }

  console.log("");
  console.log(
    `Служебные блоки: изображений ${counters.imagesDropped} (осталась подпись), тестов-ссылок ${counters.quizzesDropped} (пропущены), ` +
      `длинных вопросов разрезано ${counters.splitQuestions}, номеров-дублей в методичке ${counters.duplicateQuestionIds}, ` +
      `дублей текста убрано ${manifest.stats.duplicatesRemoved}`
  );
  console.log(
    `DOCX: ${manifest.stats.docxFiles} файлов, ${manifest.stats.docxChunks} чанков; ` +
      `блоков-дублей .md пропущено ${manifest.stats.docxBlocksSkipped}, служебных строк ${manifest.stats.docxBlocksFiltered}, ` +
      `файлов-дубликатов ${manifest.stats.docxDuplicateFiles}`
  );
  console.log(
    `Портал: ${manifest.stats.portalFiles} файлов — вопросов ${manifest.stats.portalQuestions}, билетов ${manifest.stats.portalTickets}, ` +
      `шпаргалка ${manifest.stats.portalCheatChunks} чанков, конспектов ${manifest.stats.portalLectureChunks}, ` +
      `таблиц ${manifest.stats.portalTableRows}, рецептов ${manifest.stats.portalRecipes}`
  );
  console.log(
    `Материалы: ${manifest.stats.materialPages} страниц, ${manifest.stats.materialChunks} чанков` +
      (manifest.stats.materialDirReady ? "" : " (корпус не собран)")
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
  console.log(`Записано в seeds/content/knowledge: ${result.files.size} файлов`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
