/**
 * Шарды: лимит размера, схема клиента (`src/lib/knowledge/types.ts`),
 * манифест и отсутствие дублей текста внутри шарда.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildIndex } from "../build_index.mjs";
import { SHARD_LIMIT_BYTES } from "../lib/pack.mjs";
import { prepareBody, splitFrontmatter } from "../lib/text.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

const { files, manifest } = buildIndex();

test("каждый шард не тяжелее 600 КБ", () => {
  let checked = 0;
  for (const [rel, text] of files) {
    if (!rel.endsWith(".json") || rel === "manifest.json") continue;
    const bytes = Buffer.byteLength(text, "utf8");
    assert.ok(bytes <= SHARD_LIMIT_BYTES, `${rel}: ${bytes} байт > ${SHARD_LIMIT_BYTES}`);
    checked += 1;
  }
  assert.ok(checked >= 10, `ожидалось не меньше 10 шардов, получено ${checked}`);
});

test("шард проходит проверки клиента", () => {
  for (const [rel, text] of files) {
    if (!rel.endsWith(".json") || rel === "manifest.json") continue;
    const shard = JSON.parse(text);
    assert.ok(Array.isArray(shard.chunks) && shard.chunks.length > 0, `${rel}: нет чанков`);
    for (const chunk of shard.chunks) {
      assert.equal(typeof chunk.id, "string");
      assert.equal(typeof chunk.text, "string");
      // Совсем короткие фрагменты (эссе из одного названия) в источнике есть —
      // клиент их отфильтрует на поиске; пустых быть не должно.
      assert.ok(chunk.text.trim().length > 0, `${chunk.id}: пустой текст`);
      assert.equal(typeof chunk.source, "object");
      assert.equal(typeof chunk.source.title, "string");
      assert.equal(typeof chunk.source.file, "string");
      assert.equal(typeof chunk.source.url, "string");
      assert.equal(typeof chunk.subject, "string");
      assert.equal(typeof chunk.section, "string");
    }
  }
});

test("манифест описывает все шарды и сходится по числам", () => {
  const parsed = JSON.parse(files.get("manifest.json"));
  assert.equal(parsed.version, 1);
  let chunks = 0;
  for (const [subject, index] of Object.entries(parsed.subjects)) {
    assert.ok(Array.isArray(index.shards) && index.shards.length > 0, `${subject}: нет шардов`);
    for (const ref of index.shards) {
      assert.equal(typeof ref.id, "string");
      assert.equal(typeof ref.title, "string");
      assert.equal(typeof ref.file, "string");
      assert.ok(files.has(ref.file), `${ref.file}: шард не сгенерирован`);
      const shard = JSON.parse(files.get(ref.file));
      assert.equal(ref.chunks, shard.chunks.length, `${ref.file}: число чанков в манифесте не сходится`);
      assert.equal(ref.bytes, Buffer.byteLength(files.get(ref.file), "utf8"), `${ref.file}: размер в манифесте не сходится`);
      chunks += shard.chunks.length;
    }
  }
  assert.equal(parsed.stats.chunks, chunks);
  assert.equal(parsed.stats.shards, [...files.keys()].filter((rel) => rel.endsWith(".json") && rel !== "manifest.json").length);
});

test("в одном шарде нет двух чанков с одинаковым текстом", () => {
  for (const [rel, text] of files) {
    if (!rel.endsWith(".json") || rel === "manifest.json") continue;
    const texts = JSON.parse(text).chunks.map((chunk) => chunk.text);
    assert.equal(new Set(texts).size, texts.length, `${rel}: есть дубли текста`);
  }
});

test("разделы physiology покрыты: каждый шард привязан к разделу предмета", () => {
  const sections = new Set([
    "vozbudimye",
    "cns",
    "krov-endokrin",
    "dyhanie",
    "serdce",
    "pishchevarenie",
    "sensornye",
  ]);
  const covered = new Set();
  for (const [rel, text] of files) {
    if (!rel.startsWith("physiology/") || rel === "manifest.json") continue;
    for (const chunk of JSON.parse(text).chunks) covered.add(chunk.section);
  }
  // Семь разделов страницы предмета обязаны присутствовать. Дополнительно
  // может появиться `portal` (вопросы, билеты, шпаргалки) — это отдельный
  // раздел, он не подменяет тематические.
  for (const section of sections) assert.ok(covered.has(section), `физиология: нет раздела ${section}`);
  for (const section of covered) assert.ok(section === "portal" || sections.has(section), `лишний раздел физиологии: ${section}`);
});

test("текст чанка дословно есть в своём источнике", () => {
  // Защита от перепутанных файлов/склеек: каждый лекционный чанк обязан
  // находиться в подготовленном тексте именно той лекции, на которую ссылается.
  const prepared = new Map();
  const read = (rel) => {
    if (!prepared.has(rel)) {
      const raw = readFileSync(path.join(REPO, rel), "utf8");
      prepared.set(rel, prepareBody(splitFrontmatter(raw).body).text.replace(/\s+/g, " "));
    }
    return prepared.get(rel);
  };
  let checked = 0;
  for (const [rel, text] of files) {
    if (!rel.endsWith(".json") || rel === "manifest.json") continue;
    for (const chunk of JSON.parse(text).chunks) {
      if (chunk.source.kind !== "lecture") continue;
      const head = chunk.text.slice(0, 60).replace(/\s+/g, " ");
      assert.ok(read(chunk.source.file).includes(head), `${chunk.id}: текст не найден в ${chunk.source.file}`);
      checked += 1;
    }
  }
  assert.ok(checked > 1000, `проверено всего ${checked} чанков`);
});
