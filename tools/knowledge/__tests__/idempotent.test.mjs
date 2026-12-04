/**
 * Идемпотентность: один и тот же вход -> байт-в-байт тот же индекс.
 * Меняется только контент источников, и тогда `--check` обязан это заметить.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { buildIndex } from "../build_index.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const OUT = path.join(REPO, "public", "content", "knowledge");

const fingerprint = (files) =>
  createHash("sha256")
    .update([...files.entries()].map(([rel, text]) => `${rel}\u0000${createHash("sha256").update(text).digest("hex")}`).join("\n"))
    .digest("hex");

test("два прогона дают одинаковый индекс", () => {
  assert.equal(fingerprint(buildIndex().files), fingerprint(buildIndex().files));
});

test("манифест хранит sha256 входов, а не отметку времени", () => {
  const manifest = JSON.parse(buildIndex().files.get("manifest.json"));
  assert.equal(manifest.inputs && typeof manifest.inputs, "object");
  const entries = Object.entries(manifest.inputs);
  // 63 лекции + 7 эталонов .md + DOCX + JSON порталов (с ticket-banks) + материалы.
  assert.ok(entries.length >= 150, `ожидалось не меньше 150 входов, получено ${entries.length}`);
  for (const required of [
    "public/content/lectures/physiology/lec-75da7a3c6a354eed.md",
    "docs/physiology-explanations/cns-2026-11-28.md",
    "docs/physiology-explanations/cns-2026-11-28-v2.docx",
    "public/content/portals/mc-physiology-physio-blood.json",
    "public/content/portals/ticket-banks/physiology.json",
  ]) {
    assert.ok(manifest.inputs[required], `в манифесте нет входа: ${required}`);
  }
  for (const [file, info] of entries) {
    assert.match(info.sha256, /^[0-9a-f]{64}$/, `${file}: не sha256`);
    assert.ok(info.bytes > 0, `${file}: пустой файл`);
  }
  assert.equal(JSON.stringify(manifest).includes("generatedAt"), false);
});

test("индекс на диске совпадает с пересборкой (--check)", (t) => {
  if (!existsSync(path.join(OUT, "manifest.json"))) {
    t.skip("индекс ещё не собран: node tools/knowledge/build_index.mjs");
    return;
  }
  const { files } = buildIndex();
  for (const [rel, text] of files) {
    const abs = path.join(OUT, rel);
    assert.ok(existsSync(abs), `нет файла: ${rel}`);
    assert.equal(readFileSync(abs, "utf8"), text, `устарел: ${rel}`);
  }
});
