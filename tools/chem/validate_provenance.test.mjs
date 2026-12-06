// Ф4-05: валидатор происхождения не должен пропускать вопрос без источника.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { main, unitsFromBank, validateBanks } from "./validate_provenance.mjs";
import { normalizeProvenance, summarizeProvenance } from "../../src/lib/chemistry/provenance.ts";

async function fixture(data) {
  const dir = await mkdtemp(path.join(tmpdir(), "provenance-"));
  const file = path.join(dir, "bank.json");
  await writeFile(file, JSON.stringify(data), "utf8");
  return file;
}

test("вопрос без источника блокирует импорт", async () => {
  const file = await fixture({ themes: [{ id: "1.1", questions: [{ num: 1, text: "Без источника" }] }] });
  const report = await validateBanks([file], { root: path.dirname(file), registry: { banks: {} } });
  assert.equal(report.total, 1);
  assert.equal(report.withSource, 0);
  assert.equal(report.unknown, 1);
  assert.equal(report.ok, false);
  assert.equal(report.missing.length, 1);
  assert.equal(await main([file], { root: path.dirname(file) }), 1);
});

test("--allow-unknown разрешает импорт, статус остаётся unknown", async () => {
  const file = await fixture({ themes: [{ id: "1.1", questions: [{ num: 1, text: "Без источника" }] }] });
  const report = await validateBanks([file], { root: path.dirname(file), registry: { banks: {} }, allowUnknown: true });
  assert.equal(report.ok, true);
  assert.equal(report.unknown, 1);
  assert.equal(await main(["--allow-unknown", file], { root: path.dirname(file) }), 0);
});

test("источник сборника наследуется вопросом", async () => {
  const file = await fixture({ themes: { "1.1": { questions: [{ num: 4, text: "Источник в реестре" }] } } });
  const registry = {
    banks: {
      "bank.json": { source: "Часть I (ДВГМУ, 2016)", version: 1, status: "draft", checked_at: "2026-12-06" },
    },
  };
  const report = await validateBanks([file], { root: path.dirname(file), registry });
  assert.equal(report.total, 1);
  assert.equal(report.withSource, 1);
  assert.equal(report.draft, 1);
  assert.equal(report.ok, true);
});

test("источник вопроса важнее источника сборника", () => {
  const units = unitsFromBank(
    { themes: [{ id: "2.1", questions: [{ num: 7, source: "chem3-01-12" }] }] },
    "bank.json",
    { banks: { "bank.json": { source: "Сборник", version: 1, status: "draft" } } },
  );
  assert.equal(units[0].source, "chem3-01-12");
});

test("каталог сканов: темы-оглавление не скрывают страницы", () => {
  const units = unitsFromBank(
    { themes: [{ id: "1.1", title: "Тема" }], pages: [{ page_pdf: 1 }, { page_pdf: 2 }] },
    "catalog.json",
    { banks: {} },
  );
  assert.equal(units.length, 2);
  assert.equal(units[0].status, "unknown");
});

test("статус checked без источника или версии понижается", () => {
  assert.equal(normalizeProvenance({ status: "checked" }).status, "unknown");
  assert.equal(normalizeProvenance({ source: "Сборник", status: "checked" }).status, "draft");
  assert.equal(
    normalizeProvenance({ source: "Сборник", version: 2, status: "checked", checked_at: "2026-12-06" }).status,
    "checked",
  );
});

test("счётчики: всего, с источником, unknown", () => {
  const summary = summarizeProvenance([
    { id: "a", ...normalizeProvenance({ source: "Сборник", version: 1, checked_at: "2026-12-06" }) },
    { id: "b", ...normalizeProvenance({}) },
  ]);
  assert.deepEqual(
    { total: summary.total, withSource: summary.withSource, unknown: summary.unknown },
    { total: 2, withSource: 1, unknown: 1 },
  );
});
