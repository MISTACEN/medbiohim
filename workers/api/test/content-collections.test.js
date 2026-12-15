import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

test("content collections API is mounted under subjects, read-only and authenticated", async () => {
  const index = await source("../src/index.ts");
  assert.match(index, /import contentCollections from "\.\/routes\/content-collections"/);
  assert.match(index, /v1\.route\("\/content-collections", gatedModule\("subjects", contentCollections\)\)/);

  const route = await source("../src/routes/content-collections.ts");
  assert.match(route, /router\.get\("\/", requireAuth/);
  assert.match(route, /router\.get\("\/:key", requireAuth/);
  assert.match(route, /from\("content_collections"\)/);
  assert.match(route, /from\("content_collection_items"\)/);
  assert.doesNotMatch(route, /\.insert\(/);
  assert.doesNotMatch(route, /\.update\(/);
  assert.doesNotMatch(route, /\.delete\(/);
  assert.match(route, /\.eq\("is_published", true\)/);
  assert.match(route, /DB_UNAVAILABLE/);
});

test("content collections migration has RLS, read policy and no authenticated writes", async () => {
  const migration = await source("../../../database/migrations/20261215130000_content_collections.sql");
  assert.match(migration, /create table if not exists public\.content_collections/);
  assert.match(migration, /create table if not exists public\.content_collection_items/);
  assert.match(migration, /alter table public\.content_collections enable row level security/);
  assert.match(migration, /alter table public\.content_collection_items enable row level security/);
  assert.match(migration, /create policy content_collections_read on public\.content_collections/);
  assert.match(migration, /create policy content_collection_items_read on public\.content_collection_items/);
  assert.match(migration, /grant select on public\.content_collections to authenticated/);
  assert.doesNotMatch(migration, /grant (insert|update|delete)/i);
});
