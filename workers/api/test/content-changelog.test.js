import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * У-792: публичный changelog контента — без авторизации, только опубликованное
 * и неархивированное, скользящие недели, заголовок вопроса без HTML.
 */
test("changelog контента: публичный, только опубликованное, скользящие недели", async () => {
  const route = await readFile(path.join(ROOT, "src/routes/content-changelog.ts"), "utf8");
  const index = await readFile(path.join(ROOT, "src/index.ts"), "utf8");
  assert.match(route, /^changelog\.get\("\/", async \(c\) => \{/m); // без requireAuth
  assert.doesNotMatch(route, /requireAuth/);
  assert.match(route, /const WEEK_MS = 7 \* 24 \* 60 \* 60 \* 1000/);
  assert.match(route, /MAX_WEEKS = 8/);
  assert.match(route, /\.eq\("is_published", true\)\.is\("archived_at", null\)/);
  assert.match(route, /function stripHtml/);
  assert.match(index, /v1\.route\("\/content-changelog", contentChangelog\)/);
});
