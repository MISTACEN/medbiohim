import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * B-193: в статичный offline.html попал случайный JSX-фрагмент `{" "}` —
 * на странице офлайна было видно «Попробуйте зеркало:{" "}». Статика живёт
 * вне React, поэтому гейт проверяет сам файл, а не рендер.
 */
const ROOT = path.resolve(import.meta.dirname, "..");

test("в статических страницах нет JSX-литералов", async () => {
  const files = ["public/offline.html", "public/manifest.webmanifest"];
  for (const rel of files) {
    const text = await readFile(path.join(ROOT, rel), "utf8").catch(() => null);
    if (!text) continue;
    assert.ok(!/\{" "\}/.test(text), `${rel}: остался литерал {" "}`);
    assert.ok(!/\{"\\n"\}/.test(text), `${rel}: остался литерал {"\\n"}`);
  }
});
