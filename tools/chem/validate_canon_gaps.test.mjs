// Ф4-04: валидатор рабочего листа не должен пропускать запись без ключа или текста.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { DEFAULT_FILE, ROOT, main, validateGaps } from "./validate_canon_gaps.mjs";

async function fixture(document) {
  const dir = await mkdtemp(path.join(tmpdir(), "canon-gaps-"));
  const file = path.join(dir, "gaps.json");
  await writeFile(file, JSON.stringify(document), "utf8");
  return file;
}

function gap(overrides = {}) {
  return {
    question_key: "chem-part1-t1_1-n50",
    text: "Циклобутан и бутен — это",
    options: ["гомологи", "межклассовые изомеры"],
    proposed_answer: "2",
    needs_curator: true,
    ...overrides,
  };
}

function documentWith(...gaps) {
  return { schema: "chem-canon-gaps/v1", counts: { total: gaps.length }, gaps };
}

test("корректный файл проходит, код 0", async () => {
  const file = await fixture(documentWith(gap()));
  const report = validateGaps(documentWith(gap()));
  assert.equal(report.ok, true);
  assert.equal(report.total, 1);
  assert.equal(await main([file], { root: path.dirname(file) }), 0);
});

test("запись без question_key — ошибка и код 1", async () => {
  const document = documentWith(gap({ question_key: undefined }));
  const file = await fixture(document);
  const report = validateGaps(document);
  assert.equal(report.ok, false);
  assert.match(report.errors.join("\n"), /нет question_key/);
  assert.equal(await main([file], { root: path.dirname(file) }), 1);
});

test("пустой question_key — ошибка", () => {
  const report = validateGaps(documentWith(gap({ question_key: "   " })));
  assert.equal(report.ok, false);
  assert.match(report.errors.join("\n"), /нет question_key/);
});

test("пустой text — ошибка и код 1", async () => {
  const document = documentWith(gap({ text: " " }));
  const file = await fixture(document);
  const report = validateGaps(document);
  assert.equal(report.ok, false);
  assert.match(report.errors.join("\n"), /пустой text/);
  assert.equal(await main([file], { root: path.dirname(file) }), 1);
});

test("повтор question_key — ошибка", () => {
  const report = validateGaps(documentWith(gap(), gap({ text: "Другой вопрос" })));
  assert.equal(report.ok, false);
  assert.match(report.errors.join("\n"), /уже встречался/);
});

test("options не массив и needs_curator не true — ошибки", () => {
  const report = validateGaps(documentWith(gap({ options: "гомологи", needs_curator: false })));
  assert.equal(report.ok, false);
  assert.match(report.errors.join("\n"), /options должен быть массивом/);
  assert.match(report.errors.join("\n"), /needs_curator должен быть true/);
});

test("неизвестная schema — ошибка", () => {
  const report = validateGaps({ schema: "other/v1", gaps: [gap()] });
  assert.equal(report.ok, false);
  assert.match(report.errors.join("\n"), /Ожидается schema/);
});

test("битый JSON — код 2", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "canon-gaps-"));
  const file = path.join(dir, "broken.json");
  await writeFile(file, "{ не json", "utf8");
  assert.equal(await main([file], { root: dir }), 2);
});

test("реальный файл: 51 запись, 29 без ключа и 22 match без пары", async () => {
  const document = JSON.parse(await readFile(path.join(ROOT, DEFAULT_FILE), "utf8"));
  const report = validateGaps(document);
  assert.equal(report.ok, true);
  assert.equal(document.counts.total, 51);
  assert.equal(document.gaps.filter((item) => item.kind === "mcq").length, 29);
  assert.equal(document.gaps.filter((item) => item.kind === "match").length, 22);
  for (const item of document.gaps) {
    assert.ok(item.question_key && item.question_key.trim(), "question_key заполнен");
    assert.ok(item.text && item.text.trim(), "text заполнен");
    assert.equal(item.needs_curator, true);
  }
});
