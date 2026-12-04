/**
 * Материалы (`knowledge-src/materials`) — необязательный корпус: его пишет
 * другой инструмент. Индекс обязан работать и без папки, и с ней.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { buildIndex } from "../build_index.mjs";
import { buildMaterials } from "../lib/materials.mjs";

test("без папки материалов индекс собирается, корпус пуст", () => {
  const empty = mkdtempSync(path.join(os.tmpdir(), "knowledge-empty-"));
  try {
    const { buckets, counters } = buildMaterials({ repo: empty });
    assert.equal(buckets.size, 0);
    assert.equal(counters.dirExists, false);
    assert.equal(counters.files, 0);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});

test("страницы материалов дают чанки со ссылкой на страницу материалов", () => {
  const { manifest } = buildIndex();
  if (!manifest.stats.materialDirReady) return;
  assert.ok(manifest.stats.materialChunks > 0);
  const { files } = buildIndex();
  const mats = [];
  for (const [rel, text] of files) {
    if (!rel.endsWith(".json") || rel === "manifest.json") continue;
    mats.push(...JSON.parse(text).chunks.filter((chunk) => chunk.source.kind === "material"));
  }
  // В шарде отбрасываются точные дубли текста (dedupeChunks), поэтому на диске
  // чанков может быть на единицы меньше счётчика корпуса.
  assert.ok(mats.length <= manifest.stats.materialChunks, `${mats.length} > ${manifest.stats.materialChunks}`);
  assert.ok(mats.length >= manifest.stats.materialChunks - 5, `потеряно слишком много: ${mats.length}`);
  for (const chunk of mats) {
    assert.match(chunk.id, /^mat:[a-z_]+:.+(#\d+)?$/);
    assert.equal(chunk.section, "materials");
    assert.ok(chunk.source.url.startsWith("/materials?subject_slug="), chunk.source.url);
  }
});
