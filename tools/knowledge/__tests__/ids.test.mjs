/**
 * Идентификаторы стабильны и уникальны: по ним фронтенд открывает источник,
 * а повторный прогон не должен менять id (иначе кэш и ссылки поедут).
 */
import assert from "node:assert/strict";
import test from "node:test";

import { buildIndex } from "../build_index.mjs";
import { parseColloquium } from "../lib/sources.mjs";

test("id чанков уникальны во всём индексе", () => {
  const { files } = buildIndex();
  const seen = new Set();
  for (const [rel, text] of files) {
    if (!rel.endsWith(".json") || rel === "manifest.json") continue;
    for (const chunk of JSON.parse(text).chunks) {
      assert.match(
        chunk.id,
        /^(lec:[a-z]+\/[^\s#]+#\d+|coll:[a-z-]+:z\d+-[a-z0-9]+-\d+(-\d+)?(#\d+)?|docx:[^\s#]+#\d+(-2)?|mat:[a-z_]+:[^\s#]+(#\d+)?|qa:[a-z_]+\/[^\s:]+:[^\s#]+(#\d+)?|tkt:[a-z_]+\/[^\s:]+:[^\s#]+(#\d+)?|arc:[a-z_]+\/[^\s:]+:[^\s#]+#\d+|tab:[a-z_]+\/[^\s:]+:[^\s#]+(#\d+)?|rx:[a-z_]+\/[^\s:]+:[^\s#]+|cheat:[a-z_]+\/[^\s#]+#\d+)$/,
        chunk.id
      );
      assert.ok(!seen.has(chunk.id), `дубль id: ${chunk.id}`);
      seen.add(chunk.id);
    }
  }
  assert.ok(seen.size > 9000, `ожидалось больше 9000 чанков, получено ${seen.size}`);
});

test("id лекции выводится из файла и номера, а не из порядка прогона", () => {
  const { files } = buildIndex();
  const cns = JSON.parse(files.get("physiology/cns.json"));
  const lecture = cns.chunks.find((chunk) => chunk.source.file.endsWith("lec-75da7a3c6a354eed.md"));
  assert.ok(lecture, "лекция ЦНС должна попасть в раздел cns");
  assert.match(lecture.id, /^lec:physiology\/lec-75da7a3c6a354eed#\d+$/);
  assert.equal(lecture.source.url, "/lectures/lec-75da7a3c6a354eed");
  assert.equal(lecture.section, "cns");
  assert.equal(lecture.subject, "physiology");
});

test("id вопроса коллоквиума включает занятие, вид и номер", () => {
  const { files } = buildIndex();
  const cns = JSON.parse(files.get("physiology/cns.json"));
  const ids = new Set(cns.chunks.map((chunk) => chunk.id));
  assert.ok(ids.has("coll:cns:z1-kv-1"), "первый контрольный вопрос занятия 1 должен иметь id coll:cns:z1-kv-1");
  const item = cns.chunks.find((chunk) => chunk.id === "coll:cns:z1-kv-1");
  assert.equal(item.source.kind, "colloquium");
  assert.equal(item.source.url, "/subjects/physiology?tab=attestations&kind=colloquium&section=cns");
  assert.match(item.text, /Общая характеристика структурных элементов ЦНС/);
});

test("вопросы одного занятия не сталкиваются между занятиями и видами", () => {
  const raw = [
    "## Занятие 1. Первое",
    "",
    "### Контрольные вопросы",
    "",
    "1. Вопрос один.",
    "",
    "### Тестовые задания",
    "",
    "**1.** Тест один.",
    "",
    "## Занятие 2. Второе",
    "",
    "### Контрольные вопросы",
    "",
    "1. Вопрос два.",
  ].join("\n");
  const { items } = parseColloquium(raw);
  assert.deepEqual(
    items.map((item) => item.qid),
    ["z1-kv-1", "z1-test-1", "z2-kv-1"]
  );
});
