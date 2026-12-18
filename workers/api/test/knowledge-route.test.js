import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

test("knowledge API is mounted under /knowledge, read-only and authenticated", async () => {
  const index = await source("../src/index.ts");
  assert.match(index, /import knowledge from "\.\/routes\/knowledge"/);
  assert.match(index, /v1\.route\("\/knowledge", knowledge\)/);

  const route = await source("../src/routes/knowledge.ts");
  assert.match(route, /router\.get\("\/manifest", requireAuth/);
  assert.match(route, /router\.get\("\/:subject\/:section", requireAuth/);
  assert.match(route, /from\("knowledge_shards"\)/);
  assert.doesNotMatch(route, /\.insert\(/);
  assert.doesNotMatch(route, /\.update\(/);
  assert.doesNotMatch(route, /\.delete\(/);
  assert.match(route, /NOT_FOUND/);
  assert.match(route, /DB_UNAVAILABLE/);
  assert.match(route, /if-none-match/i);
  assert.match(route, /ETag/);
});

test("knowledge_shards migration has RLS, read policy and no authenticated writes", async () => {
  const migration = await source("../../../database/migrations/20261219120000_knowledge_shards.sql");
  assert.match(migration, /create table if not exists public\.knowledge_shards/);
  assert.match(migration, /primary key \(subject, section, shard\)/);
  assert.match(migration, /alter table public\.knowledge_shards enable row level security/);
  assert.match(migration, /create policy knowledge_shards_read on public\.knowledge_shards/);
  assert.match(migration, /grant select on public\.knowledge_shards to authenticated/);
  assert.doesNotMatch(migration, /grant (insert|update|delete)/i);
});

test("knowledge importer is dry by default and only upserts on --apply", async () => {
  const importer = await source("../../../tools/knowledge/import_knowledge_db.mjs");
  assert.match(importer, /--apply/);
  assert.match(importer, /--dry/);
  assert.match(importer, /insert into public\.knowledge_shards/);
  assert.match(importer, /on conflict \(subject, section, shard\) do update/);
  assert.doesNotMatch(importer, /delete from/i);
  assert.doesNotMatch(importer, /drop table/i);
});
