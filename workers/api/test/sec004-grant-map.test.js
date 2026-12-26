/**
 * SEC-004A (pack-368): храповик карты грантов.
 *
 * Черновик `database/migrations/20261226070000draft_sec004_revoke_grants.sql`
 * должен перечислять ровно те функции, что в §3.1 инвентаря SEC-GRANTS
 * (20 функций с EXECUTE у anon), и снимать EXECUTE у anon (public, anon) с каждой.
 * Часть B (revoke у authenticated) — только 4 оговорённые функции (решение владельца).
 *
 * Run: node --test test/sec004-grant-map.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = (path) => readFile(new URL(path, import.meta.url), "utf8");

const DRAFT = "../../../database/migrations/20261226070000draft_sec004_revoke_grants.sql";
const INVENTORY = "../../../docs/SEC-GRANTS-INVENTORY-2026-12-26.md";

function inventoryAnonFunctions(md) {
  const start = md.indexOf("### 3.1");
  const end = md.indexOf("### 3.2");
  assert.ok(start > 0 && end > start, "в инвентаре нет секции §3.1");
  const block = md.slice(start, end);
  return [...block.matchAll(/^\|\s*`([a-z][a-z0-9_]+)\(/gm)].map((m) => m[1]);
}

function revokes(sql, grantees) {
  const out = [];
  const re = /revoke\s+execute\s+on\s+function\s+public\.([a-z][a-z0-9_]*)\s*\([^)]*\)\s+from\s+([^;]+);/gi;
  for (const m of sql.matchAll(re)) {
    const list = m[2].split(",").map((s) => s.trim().toLowerCase());
    if (grantees.every((g) => list.includes(g))) out.push(m[1]);
  }
  return out;
}

test("§3.1 инвентаря: 20 функций с EXECUTE у anon — как в дампе", async () => {
  const md = await source(INVENTORY);
  const names = inventoryAnonFunctions(md);
  assert.equal(names.length, 20, `в §3.1 найдено ${names.length} функций, ожидалось 20`);
  const unique = new Set(names);
  assert.equal(unique.size, 20);
});

test("черновик SEC-004A: revoke execute у anon для всех 20 функций §3.1", async () => {
  const md = await source(INVENTORY);
  const sql = await source(DRAFT);
  const expected = inventoryAnonFunctions(md);
  const anon = new Set(revokes(sql, ["anon"]));
  for (const name of expected) {
    assert.ok(anon.has(name), `в черновике нет revoke execute ... from anon для public.${name}`);
  }
  // Ровно 20 имён §3.1 — ничего лишнего из других классов (дерево функций не расширяем)
  assert.deepEqual([...anon].sort(), [...expected].sort());
  // страховка от PUBLIC-гранта: снимаем и public (иначе anon получит EXECUTE через PUBLIC)
  const viaPublic = revokes(sql, ["public", "anon"]);
  assert.ok(viaPublic.length >= 19, `from public, anon — только ${viaPublic.length}, ожидалось ≥ 19 (у 19 из 20 есть PUBLIC-грант)`);
});

test("черновик SEC-004A: часть B (authenticated) — только 4 оговорённые функции", async () => {
  const sql = await source(DRAFT);
  const authn = new Set(revokes(sql, ["authenticated"]));
  const expected = [
    "medbiohim_group_library_drop_blocked_manager",
    "medbiohim_group_library_guard_owner",
    "medbiohim_confidence_levels",
    "medbiohim_question_provenance_counts",
  ];
  assert.deepEqual([...authn].sort(), expected.sort());
  // user-param с fallback на user-клиент трогать нельзя (решение владельца, §5(б)(3))
  for (const keep of ["me_streak", "me_today", "medbiohim_subject_outline", "questions_topic_progress"]) {
    assert.ok(!authn.has(keep), `нельзя снимать authenticated у ${keep} без решения владельца`);
  }
  // RLS-хелперы обязаны остаться у authenticated (их зовут политики)
  for (const keep of ["medbiohim_is_staff", "medbiohim_group_library_can_manage", "medbiohim_workspace_can_view"]) {
    assert.ok(!authn.has(keep), `нельзя снимать authenticated у RLS-хелпера ${keep}`);
  }
});

test("черновик SEC-004A: обёрнут в begin … rollback (не применён) и имеет откат", async () => {
  const sql = await source(DRAFT);
  assert.match(sql, /^\s*begin;\s*$/m, "нет begin;");
  assert.match(sql, /^\s*rollback;\s*$/m, "нет rollback; — черновик не должен применяться");
  assert.match(sql, /ROLLBACK \(после commit/);
  const beginAt = sql.search(/^\s*begin;\s*$/m);
  const rollbackAt = sql.search(/^\s*rollback;\s*$/m);
  assert.ok(beginAt >= 0 && rollbackAt > beginAt, "begin; должен идти до rollback;");
  // guard-блоки на месте (существование сигнатур + проверка грантов)
  assert.match(sql, /to_regprocedure\(/);
  assert.match(sql, /has_function_privilege\('anon'/);
  assert.match(sql, /has_function_privilege\('authenticated'/);
});
