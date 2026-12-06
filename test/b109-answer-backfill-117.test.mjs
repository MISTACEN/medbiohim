/**
 * B-109: эталоны из репозитория. Старый черновик на 97 строк устарел (на живой
 * базе обновлял 0 строк), пакет пересобран по точному совпадению текста вопроса
 * с public/content. Тест держит свойства, без которых пакет опасен: ровно 117
 * UPDATE, у каждого guard «только пустой answer», эталоны без HTML и транзакция
 * завершается COMMIT.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sql = await readFile(
  new URL("../docs/ANSWER-BACKFILL-117-2026-12-05.sql", import.meta.url),
  "utf8",
);

test("B-109: ровно 117 UPDATE", () => {
  assert.equal(sql.match(/^update public\.exam_questions$/gm)?.length, 117);
});

test("B-109: каждый UPDATE с guard'ом «только пустой answer»", () => {
  const blocks = sql.split(/^update public\.exam_questions$/m).slice(1);
  assert.equal(blocks.length, 117);
  for (const block of blocks) {
    assert.match(block, /and \(answer is null or btrim\(answer\) = ''\);/);
  }
});

test("B-109: в эталонах нет HTML-тегов", () => {
  assert.doesNotMatch(sql, /<strong>|<br\s*\/?>|<p>/i);
});

test("B-109: предпроверка и COMMIT на месте", () => {
  assert.match(sql, /already_filled/);
  assert.ok(sql.trimEnd().endsWith("commit;"));
});
