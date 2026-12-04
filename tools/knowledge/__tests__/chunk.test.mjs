/**
 * Резка не теряет текст.
 *
 * Склейка чанков через пустую строку обязана дать подготовленный текст
 * источника — с точностью до пробельных символов (границы абзацев при резке
 * могут сдвинуться, слова — нет). Проверяем на всех 63 лекциях, а не на одной
 * «удобной»: регрессия обычно приходит из таблиц и блоков ```base.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  MAX_CHUNK,
  MIN_CHUNK,
  chunkText,
  prepareBody,
  splitFrontmatter,
  splitLongBlock,
  squeeze,
} from "../lib/text.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const LECTURES = path.join(REPO, "public", "content", "lectures");

function lectureFiles() {
  const out = [];
  for (const subject of readdirSync(LECTURES, { withFileTypes: true })) {
    if (!subject.isDirectory()) continue;
    const dir = path.join(LECTURES, subject.name);
    for (const file of readdirSync(dir).sort()) {
      if (file.endsWith(".md")) out.push(path.join(dir, file));
    }
  }
  return out;
}

test("склейка чанков восстанавливает текст каждой лекции", () => {
  const files = lectureFiles();
  assert.equal(files.length, 63, "в public/content/lectures ожидается 63 лекции");

  for (const file of files) {
    const raw = readFileSync(file, "utf8");
    const { body } = splitFrontmatter(raw);
    const prepared = prepareBody(body);
    const chunks = chunkText(prepared.text);
    assert.ok(chunks.length > 0, `${path.basename(file)}: нет чанков`);

    const joined = chunks.map((chunk) => chunk.text).join("\n\n");
    assert.equal(
      squeeze(joined),
      squeeze(prepared.text),
      `${path.basename(file)}: при резке потерян текст`
    );
  }
});

test("длина чанка не выходит за 600–1200 знаков (кроме последнего в лекции)", () => {
  for (const file of lectureFiles()) {
    const { body } = splitFrontmatter(readFileSync(file, "utf8"));
    const chunks = chunkText(prepareBody(body).text);
    chunks.forEach((chunk, index) => {
      const isLast = index === chunks.length - 1;
      assert.ok(chunk.text.length <= MAX_CHUNK, `${path.basename(file)}#${index + 1}: ${chunk.text.length} > ${MAX_CHUNK}`);
      if (!isLast) {
        assert.ok(chunk.text.length >= MIN_CHUNK, `${path.basename(file)}#${index + 1}: ${chunk.text.length} < ${MIN_CHUNK}`);
      }
    });
  }
});

test("ссылочные блоки: image -> подпись, quiz -> пропуск, base -> глоссарий", () => {
  const body = [
    "## Раздел",
    "",
    "Абзац знания.",
    "",
    "```image",
    JSON.stringify({ url: "/x.png", caption: "Рис. 1. Схема" }),
    "```",
    "",
    "```quiz",
    JSON.stringify({ questionIds: ["00000000-0000-0000-0000-000000000000"], title: "Тест" }),
    "```",
    "",
    "```base",
    "**Термин** — определение.",
    "```",
  ].join("\n");
  const prepared = prepareBody(body);
  assert.equal(prepared.dropped.image, 1);
  assert.equal(prepared.dropped.quiz, 1);
  assert.match(prepared.text, /\[Илл\.: Рис\. 1\. Схема\]/);
  assert.match(prepared.text, /\*\*Термин\*\* — определение\./);
  assert.doesNotMatch(prepared.text, /questionIds/);
  assert.doesNotMatch(prepared.text, /```/);
});

test("длинный блок режется без потери символов и в пределах лимита", () => {
  const block = `${"Слово предложение. ".repeat(400)}`;
  const pieces = splitLongBlock(block, MAX_CHUNK);
  assert.ok(pieces.length > 1);
  for (const piece of pieces) assert.ok(piece.length <= MAX_CHUNK, `${piece.length} > ${MAX_CHUNK}`);
  assert.equal(squeeze(pieces.join("")), squeeze(block));
});

test("frontmatter читается и у CRLF-файлов", () => {
  const crlf = "---\r\nid: lec-x\r\ntitle: Тест\r\ntopic: Физиология ЦНС · занятие 01\r\n---\r\n\r\nТело.\r\n";
  const { meta, body } = splitFrontmatter(crlf);
  assert.equal(meta.id, "lec-x");
  assert.equal(meta.topic, "Физиология ЦНС · занятие 01");
  assert.equal(squeeze(body), "Тело.");
});
