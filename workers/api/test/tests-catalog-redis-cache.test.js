/**
 * Общий Upstash-кэш снимка каталога тестов:
 * второй «изолят» (сброшенный in-memory кэш) берёт снимок из Redis без RPC и
 * получает корректные Map/Set, а не пустые объекты из JSON.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try { return nextResolve(`${specifier}.ts`, context); } catch { /* default */ }
    }
    return nextResolve(specifier, context);
  },
});
test.after(() => hooks.deregister());

const { loadTestsCatalogCached, resetTestsCatalogCache } = await import("../src/routes/tests/catalog-snapshot.ts");

function makeFakeDb() {
  let calls = 0;
  return {
    get calls() { return calls; },
    async rpc(name, args) {
      calls += 1;
      assert.equal(name, "medbiohim_tests_catalog_snapshot");
      return {
        data: {
          tests: [{ id: "t1", title: "Тест 1", subject_id: args.p_subject_id }],
          counts: { t1: 2 },
          sets: { t1: ["q1", "q2"] },
          truncated: false,
        },
        error: null,
      };
    },
  };
}

test("общий Redis-кэш: второй изолят читает из кэша без RPC, Map/Set гидратируются", async () => {
  resetTestsCatalogCache();
  const redisData = new Map();
  const store = {
    async get(key) {
      const raw = redisData.get(key);
      return raw === undefined ? null : JSON.parse(raw);
    },
    async set(key, value) { redisData.set(key, JSON.stringify(value)); },
  };

  const db1 = makeFakeDb();
  const first = await loadTestsCatalogCached(db1, "subj-1", { store });
  assert.equal(db1.calls, 1, "первый вызов идёт в БД");
  assert.equal(first.counts.get("t1"), 2);

  // Сброс памяти изолята имитирует другой инстанс Worker.
  resetTestsCatalogCache();
  const db2 = makeFakeDb();
  const second = await loadTestsCatalogCached(db2, "subj-1", { store });
  assert.equal(db2.calls, 0, "второй изолят взял снимок из общего Redis без запроса к БД");
  assert.equal(second.tests.length, 1);
  assert.equal(second.counts.get("t1"), 2, "counts гидратирован в Map");
  assert.ok(second.questionSets.get("t1") instanceof Set, "questionSets — Set");
  assert.ok(second.questionSets.get("t1").has("q2"));

  resetTestsCatalogCache();
});
