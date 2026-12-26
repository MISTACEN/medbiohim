/**
 * wave59-K: общий список тем /tests/readiness кэшируется (политика
 * tests:readiness-topics, 600/3600), per-user чтения (progress, prep) —
 * по-прежнему на каждый запрос.
 *
 * Поднят настоящий Hono-роутер `src/routes/tests/08-readiness.ts`. Подменены
 * края: `middleware/auth.ts` (пользователь + фейковая БД) и `lib/redis.ts`
 * (getRedis → память).
 *
 * Run: cd workers/api && node --test test/readiness-topics-cache.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_READINESS_CACHE__;
  c.set("user", state.user);
  c.set("accessToken", "fake-access-token");
  c.set("supabase", state.db);
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const REDIS_STUB = `
export function getRedis() { return globalThis.__MBH_READINESS_CACHE__.redis; }
export async function rateLimit() { return { allowed: true, remaining: 10 }; }
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* обычный резолвер */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/middleware/auth.ts")) return { format: "module", source: AUTH_STUB, shortCircuit: true };
    if (url.endsWith("/lib/redis.ts")) return { format: "module", source: REDIS_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

const USER_A = { id: "11111111-1111-4111-8111-111111111111", email: "a@example.test" };
const USER_B = { id: "22222222-2222-4222-8222-222222222222", email: "b@example.test" };
const TOPIC_ID = "t1000000-0000-4000-8000-000000000001";

function makeRedis() {
  const store = new Map();
  return {
    store,
    async get(key) {
      return store.has(key) ? JSON.parse(store.get(key)) : null;
    },
    async set(key, value) {
      store.set(key, JSON.stringify(value));
      return "OK";
    },
  };
}

/** Фейковая БД: считает чтения по таблицам, ошибки задаются по имени таблицы. */
function makeDb(state) {
  function from(table) {
    const query = { filters: [] };
    function execute() {
      state.reads[table] = (state.reads[table] || 0) + 1;
      if (state.errors?.[table]) return { data: null, error: { message: state.errors[table] } };
      let out = (state.tables[table] || []).slice();
      for (const [column, value] of query.filters) {
        out = out.filter((row) => String(row?.[column]) === String(value));
      }
      if (table === "user_topic_progress") {
        out = out.filter((row) => String(row.user_id) === String(state.user.id));
      }
      return { data: out, error: null };
    }
    const api = {
      select() { return api; },
      eq(column, value) { query.filters.push([column, value]); return api; },
      order() { return api; },
      limit() { return api; },
      not() { return api; },
      then(resolve, reject) {
        return Promise.resolve(execute()).then(resolve, reject);
      },
    };
    return api;
  }
  return { from };
}

function setup({ tables = {}, errors = null } = {}) {
  const state = {
    user: USER_A,
    tables: {
      topics: [{ id: TOPIC_ID, title: "Тема 1" }],
      user_topic_progress: [{ user_id: USER_A.id, topic_id: TOPIC_ID, percent: 80 }],
      test_preparation_results: [],
      ...tables,
    },
    errors,
    reads: {},
    redis: makeRedis(),
  };
  state.db = makeDb(state);
  globalThis.__MBH_READINESS_CACHE__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { registerReadinessRoutes } = await import("../src/routes/tests/08-readiness.ts");
    const app = new Hono();
    registerReadinessRoutes(app);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function get() {
  const app = await compose();
  const response = await app.request("/readiness", { method: "GET" }, {});
  return { status: response.status, body: await response.json() };
}

test("readiness: повторный вызов не читает topics второй раз, per-user чтения — каждый раз", async () => {
  const state = setup();

  const first = await get();
  assert.equal(first.status, 200);
  assert.equal(first.body.data.started, 1, "прогресс по теме засчитан");
  assert.equal(state.reads.topics, 1);
  assert.equal(state.redis.store.size, 1, "список тем положен в кэш");
  const [key] = [...state.redis.store.keys()];
  assert.match(key, /^cache:v1:tests:readiness-topics:[0-9a-f]{8}$/);

  const second = await get();
  assert.equal(second.status, 200);
  assert.deepEqual(second.body.data, first.body.data, "ответ из кэша тот же");
  assert.equal(state.reads.topics, 1, "повторный вызов не читает topics");
  assert.equal(state.reads.user_topic_progress, 2, "progress — per-user, читается снова");
  assert.equal(state.reads.test_preparation_results, 2, "prep — per-user, читается снова");
});

test("readiness: список тем общий для пользователей, прогресс — свой", async () => {
  const state = setup({
    tables: {
      user_topic_progress: [
        { user_id: USER_A.id, topic_id: TOPIC_ID, percent: 80 },
        { user_id: USER_B.id, topic_id: TOPIC_ID, percent: 20 },
      ],
    },
  });

  const a = await get();
  assert.equal(a.status, 200);
  assert.equal(a.body.data.started, 1);

  state.user = USER_B;
  const b = await get();
  assert.equal(b.status, 200);
  assert.equal(state.reads.topics, 1, "второй пользователь берёт тот же кэш тем");
  assert.equal(b.body.data.started, 1, "свой прогресс пользователя B");
  assert.equal(state.reads.user_topic_progress, 2);
});

test("readiness: ошибка БД по topics не кэшируется", async () => {
  const state = setup({ errors: { topics: "connection refused" } });

  const first = await get();
  assert.equal(first.status, 503);
  assert.equal(first.body.error.code, "DB_UNAVAILABLE");
  assert.equal(state.redis.store.size, 0, "503 не записан в кэш");

  const second = await get();
  assert.equal(second.status, 503);
  assert.equal(state.reads.topics, 2, "повторный запрос снова идёт в БД");
  assert.equal(state.redis.store.size, 0);
});
