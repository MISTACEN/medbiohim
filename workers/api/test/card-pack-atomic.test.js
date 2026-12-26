import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (rel) => readFile(new URL(`../../../${rel}`, import.meta.url), "utf8");

test("DATA-003: create/import используют атомарный RPC medbiohim_save_card_pack с Idempotency-Key", async () => {
  const shared = await read("workers/api/src/routes/card-packs/shared.ts");
  const crud = await read("workers/api/src/routes/card-packs/02-crud.ts");
  const imp = await read("workers/api/src/routes/card-packs/03-import.ts");
  assert.match(shared, /savePackAtomic/);
  assert.match(shared, /rpc\("medbiohim_save_card_pack"/);
  assert.match(shared, /p_idempotency_key/);
  assert.match(shared, /packIdempotencyKey/);
  assert.match(crud, /savePackAtomic\(/);
  assert.match(crud, /idempotency_key: packIdempotencyKey\(c, input\)/);
  assert.match(imp, /savePackAtomic\(/);
  assert.match(imp, /idempotency_key: packIdempotencyKey\(c, null\)/);
  // Старый путь остаётся fallback'ом без сервисного ключа.
  assert.match(crud, /insertItems\(db, pack\.id, allowedItems\)/);
});

test("DATA-003: миграция атомарного RPC — idempotency-индекс, security definer, только service_role", async () => {
  const sql = await read("database/migrations/20261227130000_card_pack_atomic_save.sql");
  assert.match(sql, /add column if not exists idempotency_key/);
  assert.match(sql, /create unique index if not exists card_packs_owner_idempotency_uniq/);
  assert.match(sql, /function public\.medbiohim_save_card_pack/);
  assert.match(sql, /security definer/);
  assert.match(sql, /set search_path = ''/);
  assert.match(sql, /on conflict \(owner_id, idempotency_key\) where idempotency_key is not null do nothing/);
  assert.match(sql, /'idempotent', true/);
  assert.match(sql, /from public;\n/);
  assert.match(sql, /from anon;/);
  assert.match(sql, /from authenticated;/);
  assert.match(sql, /grant execute on function public\.medbiohim_save_card_pack\([^)]*\) to service_role/);
  assert.match(sql, /insert into public\.content_versions/);
});
