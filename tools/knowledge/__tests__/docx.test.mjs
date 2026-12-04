/**
 * DOCX-эталоны: текст извлекается без сторонних библиотек, дубли `.md` не
 * повторяются, а уникальные блоки (которых в `.md` нет) попадают в индекс
 * дословно — склейка чанков равна уникальному тексту документа.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { buildIndex } from "../build_index.mjs";
import { buildDocxCorpus, listDocxFiles, MIN_UNIQUE_CHARS } from "../lib/docx-corpus.mjs";
import { compareKey, docxStem, docxToText, isDocxNoise } from "../lib/docx.mjs";
import { EXPLANATIONS_DIR, explanationSection } from "../lib/sources.mjs";
import { normalizeText } from "../lib/text.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const DIR = path.join(REPO, EXPLANATIONS_DIR);

/** Опорный текст раздела — исходный `.md` (с ним и сверяется DOCX). */
function references() {
  const map = new Map();
  for (const name of ["cns-2026-11-28.md", "dyhanie-vydelenie-2026-11-28.md", "krov-endokrin-2026-11-28.md",
    "pishchevarenie-obmen-2026-11-28.md", "sensornye-vnd-2026-11-28.md", "serdce-sosudistaya-2026-11-28.md",
    "vozbudimye-sistemy-2026-11-28.md"]) {
    const section = explanationSection(name);
    if (section) map.set(section, normalizeText(readFileSync(path.join(DIR, name), "utf8")));
  }
  return map;
}

test("DOCX читается zipfile-разбором: текст есть, разметки нет", () => {
  const buffer = readFileSync(path.join(DIR, "cns-2026-11-28-v2.docx"));
  const text = docxToText(buffer);
  assert.ok(text.length > 200_000, `текста слишком мало: ${text.length}`);
  assert.doesNotMatch(text, /<w:|<\/w:/, "в тексте остались XML-теги Word");
  assert.doesNotMatch(text, /instrText|delText/, "служебные поля Word попали в текст");
  assert.match(text, /Дальневосточный государственный медицинский университет/);
});

test("два прогона DOCX дают одинаковый текст и чанки", () => {
  const refs = references();
  const a = buildDocxCorpus({ repo: REPO, referenceBySection: refs });
  const b = buildDocxCorpus({ repo: REPO, referenceBySection: refs });
  const flat = (result) => [...result.buckets.entries()].flatMap(([key, chunks]) => chunks.map((chunk) => `${key}|${chunk.id}|${chunk.text}`));
  assert.deepEqual(flat(a), flat(b));
});

test("каждый DOCX либо проиндексирован, либо объяснён", () => {
  const { sources, counters } = buildDocxCorpus({ repo: REPO, referenceBySection: references() });
  const total = listDocxFiles(REPO).length;
  assert.equal(counters.files, total, "не все DOCX учтены");
  const accounted = new Set([
    ...sources.map((source) => source.file),
    ...counters.duplicateFiles.map((entry) => entry.file),
    ...counters.coverOnly.map((entry) => entry.file),
    ...counters.unmapped,
    ...counters.empty,
  ]);
  assert.equal(accounted.size, total, "есть DOCX, о котором отчёт молчит");
  assert.equal(counters.errors.length, 0, counters.errors.join("; "));
});

test("чанки DOCX дословно лежат в своём файле и не дублируют .md", () => {
  const refs = references();
  const { buckets } = buildDocxCorpus({ repo: REPO, referenceBySection: refs });
  let checked = 0;
  for (const chunks of buckets.values()) {
    for (const chunk of chunks) {
      const file = path.join(REPO, chunk.source.file);
      const sourceKey = compareKey(docxToText(readFileSync(file)));
      const sectionKey = compareKey(refs.get(chunk.section) ?? "");
      // Чанк склеен из уникальных абзацев, между ними в документе стоят
      // абзацы-дубли, поэтому проверяем построчно: каждая строка — из DOCX и
      // ни одна не взята из `.md`.
      const lines = chunk.text.split("\n").map((line) => line.trim()).filter(Boolean);
      for (const line of lines) {
        const lineKey = compareKey(line);
        assert.ok(sourceKey.includes(lineKey), `${chunk.id}: строки нет в ${chunk.source.file}: ${line.slice(0, 60)}`);
        assert.equal(sectionKey.includes(lineKey), false, `${chunk.id}: строка повторяет .md: ${line.slice(0, 60)}`);
      }
      assert.ok(chunk.text.length >= 40, `${chunk.id}: слишком короткий чанк «${chunk.text}»`);
      assert.equal(chunk.subject, "physiology");
      assert.match(chunk.source.url, /^\/subjects\/physiology\?tab=attestations&kind=colloquium&section=/);
      checked += 1;
    }
  }
  assert.ok(checked > 0, "DOCX не дал ни одного уникального чанка — проверьте дедуп");
});

test("склейка чанков DOCX равна уникальному тексту документа", () => {
  const { buckets, sources } = buildDocxCorpus({ repo: REPO, referenceBySection: references() });
  const squeeze = (text) => String(text).replace(/\s+/g, "");
  for (const source of sources) {
    const own = [...buckets.values()].flat().filter((chunk) => chunk.source.file === source.file);
    assert.equal(own.length, source.chunks, `${source.file}: число чанков не сходится`);
    assert.equal(squeeze(own.map((chunk) => chunk.text).join("\n\n")), squeeze(source.uniqueText), `${source.file}: при резке потерян текст`);
  }
});

test("служебные строки DOCX (оглавление, номера страниц) не индексируются", () => {
  assert.equal(isDocxNoise("394"), true);
  assert.equal(isDocxNoise("Занятие 2. Физиология клетки 37"), true);
  assert.equal(isDocxNoise("Контрольные вопросы 2"), true);
  assert.equal(isDocxNoise("Ответ. Тетродотоксин блокирует Na⁺-каналы, ПП сохраняется, ПД невозможен."), false);
  const { counters } = buildDocxCorpus({ repo: REPO, referenceBySection: references() });
  assert.ok(counters.blocksFiltered > 0, "фильтр служебных строк не сработал");
  assert.ok(MIN_UNIQUE_CHARS >= 300);
});

test("индекс содержит DOCX-чанки и счётчики манифеста", () => {
  const { files, manifest } = buildIndex();
  const docx = [];
  for (const [rel, text] of files) {
    if (!rel.endsWith(".json") || rel === "manifest.json") continue;
    docx.push(...JSON.parse(text).chunks.filter((chunk) => chunk.source.kind === "docx"));
  }
  assert.equal(docx.length, manifest.stats.docxChunks);
  assert.ok(docx.length > 0, "DOCX-корпус пуст");
  for (const chunk of docx) assert.match(chunk.id, /^docx:[^\s#]+#\d+(-2)?$/);
  assert.equal(manifest.stats.docxFiles, listDocxFiles(REPO).length);
  assert.ok(manifest.stats.docxBlocksSkipped > 10_000, "дедуп с .md не выполнялся");
});
