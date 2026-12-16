// У-270: резолв предмета по слагу фильтрует is_active (дубли слага не
// цепляют пустую строку) + черновик страховочного индекса в миграциях.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "..", "..");

test("SRS …/ensure: резолв предмета по слагу идёт с is_active", async () => {
  const code = await readFile(new URL("../src/routes/srs/01-summary.ts", import.meta.url), "utf8");
  const start = code.indexOf("if (!scopedSubjectId && subjectSlug)");
  assert.ok(start > 0, "в 01-summary.ts нет блока резолва слага");
  const block = code.slice(start, start + 600);
  assert.match(block, /\.from\("subjects"\)/);
  assert.match(block, /\.eq\("slug", subjectSlug\)/);
  assert.match(
    block,
    /\.eq\("is_active", true\)/,
    "резолв слага в SRS должен фильтровать is_active — иначе три строки слага дадут пустую",
  );
});

test("имена предметов в SRS тоже берутся только из активных строк", async () => {
  const code = await readFile(new URL("../src/routes/srs/shared.ts", import.meta.url), "utf8");
  const start = code.indexOf("export async function subjectNames");
  assert.ok(start > 0);
  const block = code.slice(start, start + 500);
  assert.match(block, /\.eq\("is_active", true\)/);
});

test("черновик миграции «один активный слаг» лежит в database/migrations", async () => {
  const dir = path.join(ROOT, "database/migrations");
  const file = path.join(dir, "20261217140000_subject_active_slug_unique.sql");
  await access(file);
  const sql = await readFile(file, "utf8");
  assert.match(sql, /create unique index if not exists subjects_one_active_per_slug/);
  assert.match(sql, /where is_active and slug is not null/);
});
