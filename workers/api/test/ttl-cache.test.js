/**
 * Кэш дорогих срезов воркера: один ответ на общий ключ вместо сборки на
 * каждое открытие страницы (каталог `GET /tests`, лента `trainers/feed`).
 *
 * Проверяет три свойства, от которых зависит выигрыш: повтор в пределах TTL не
 * читает источник, одновременные обращения склеиваются в один промис, ошибка не
 * кэшируется (следующий запрос пробует снова).
 */
import test from "node:test";
import assert from "node:assert/strict";

import { createTtlCache } from "../src/lib/ttl-cache.ts";

test("повтор в пределах TTL не читает источник", async () => {
  let clock = 1_000;
  const cache = createTtlCache({ ttlMs: 60_000, limit: 4, now: () => clock });
  let loads = 0;
  const load = async () => {
    loads += 1;
    return { value: loads };
  };

  const first = await cache.get("histology", load);
  clock += 1_000;
  const second = await cache.get("histology", load);

  assert.deepEqual(first, { value: 1 });
  assert.equal(second, first);
  assert.equal(loads, 1);
});

test("после TTL значение собирается заново", async () => {
  let clock = 1_000;
  const cache = createTtlCache({ ttlMs: 60_000, limit: 4, now: () => clock });
  let loads = 0;
  const load = async () => {
    loads += 1;
    return loads;
  };

  await cache.get("histology", load);
  clock += 60_001;
  const fresh = await cache.get("histology", load);

  assert.equal(fresh, 2);
  assert.equal(loads, 2);
});

test("одновременные обращения к одному ключу склеиваются", async () => {
  const cache = createTtlCache({ ttlMs: 60_000, limit: 4 });
  let loads = 0;
  const load = async () => {
    loads += 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return loads;
  };

  const [a, b, c] = await Promise.all([
    cache.get("feed", load),
    cache.get("feed", load),
    cache.get("feed", load),
  ]);

  assert.equal(loads, 1);
  assert.deepEqual([a, b, c], [1, 1, 1]);
});

test("ошибка не кэшируется: следующий запрос пробует снова", async () => {
  const cache = createTtlCache({ ttlMs: 60_000, limit: 4 });
  let loads = 0;
  const load = async () => {
    loads += 1;
    if (loads === 1) throw new Error("DB_UNAVAILABLE");
    return "ok";
  };

  await assert.rejects(() => cache.get("catalog", load));
  const value = await cache.get("catalog", load);

  assert.equal(value, "ok");
  assert.equal(loads, 2);
  assert.equal(cache.size, 1);
});

test("invalidate снимает один ключ или весь кэш", async () => {
  const cache = createTtlCache({ ttlMs: 60_000, limit: 4 });
  let loads = 0;
  const load = async () => {
    loads += 1;
    return loads;
  };

  await cache.get("a", load);
  await cache.get("b", load);
  assert.equal(cache.size, 2);

  cache.invalidate("a");
  await cache.get("a", load);
  assert.equal(loads, 3);
  assert.equal(cache.size, 2);

  cache.invalidate();
  assert.equal(cache.size, 0);
});
