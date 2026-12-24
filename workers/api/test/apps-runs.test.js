/**
 * OS-APP-CONSTRUCTOR — прогресс прогона `/apps/:id/run` (таблица os_app_runs).
 *
 * Проверяем контракт: один прогон на пару app+user (повторный PUT обновляет
 * строку, а не плодит дубли), владелец берётся из сессии, чужое приватное —
 * 404, чужое публичное — можно вести свой прогресс, мусор в state — 422,
 * отсутствие таблицы — 503 DB_UNAVAILABLE.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const APP_OWN = "c1000000-0000-4000-8000-000000000021";
const APP_PUBLIC = "c1000000-0000-4000-8000-000000000022";
const APP_PRIVATE = "c1000000-0000-4000-8000-000000000023";
const TOKEN = "student-token";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_APP_RUNS__;
  const header = c.req.header("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || !state.tokens.includes(token)) {
    return c.json({ ok: false, error: { code: "UNAUTHORIZED", message: "Требуется авторизация" }, requestId: "test" }, 401);
  }
  c.set("user", state.user);
  c.set("accessToken", token);
  c.set("supabase", state.db);
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* обычный резолвер попробует сам */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/middleware/auth.ts")) {
      return { format: "module", source: AUTH_STUB, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

function makeDb({ tables, fail = new Set() }) {
  return {
    from(tableName) {
      const ctx = { table: tableName, op: "select", payload: null, filters: [], orders: [], limit: null };
      const rowsOf = () => (tables[ctx.table] || (tables[ctx.table] = []));
      const dbError = () => ({ code: "42P01", message: `relation "${ctx.table}" does not exist` });
      const matches = (row) =>
        ctx.filters.every(([kind, column, value]) => (kind === "eq" ? String(row[column] ?? "") === String(value ?? "") : true));
      const exec = () => {
        if (fail.has(ctx.table)) return { data: null, error: dbError() };
        const rows = rowsOf();
        if (ctx.op === "insert") {
          const row = { id: globalThis.crypto.randomUUID(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...ctx.payload };
          rows.push(row);
          return { data: [row], error: null };
        }
        if (ctx.op === "update") {
          const hit = rows.filter(matches);
          for (const row of hit) Object.assign(row, ctx.payload);
          return { data: hit, error: null };
        }
        let hit = rows.filter(matches).map((row) => ({ ...row }));
        for (const [column, ascending] of [...ctx.orders].reverse()) {
          hit.sort((a, b) => String(a[column] ?? "").localeCompare(String(b[column] ?? "")) * (ascending ? 1 : -1));
        }
        if (ctx.limit != null) hit = hit.slice(0, ctx.limit);
        return { data: hit, error: null };
      };
      const single = (maybe) => {
        const result = exec();
        if (result.error) return Promise.resolve({ data: null, error: result.error });
        const row = (result.data || [])[0] ?? null;
        if (!row && !maybe) return Promise.resolve({ data: null, error: { code: "PGRST116", message: "no rows" } });
        return Promise.resolve({ data: row, error: null });
      };
      const query = {
        select() { return query; },
        insert(payload) { ctx.op = "insert"; ctx.payload = payload; return query; },
        update(payload) { ctx.op = "update"; ctx.payload = payload; return query; },
        eq(column, value) { ctx.filters.push(["eq", column, value]); return query; },
        order(column, options) { ctx.orders.push([column, options?.ascending !== false]); return query; },
        limit(n) { ctx.limit = n; return query; },
        maybeSingle() { return single(true); },
        single() { return single(false); },
        then(resolve, reject) { return Promise.resolve(exec()).then(resolve, reject); },
      };
      return query;
    },
  };
}

function fakeState({ fail = new Set() } = {}) {
  const stamp = "2026-12-20T00:00:00Z";
  const tables = {
    os_app_definitions: [
      { id: APP_OWN, owner_id: USER, kind: "trainer", title: "Моё", schema: { blocks: [] }, is_public: false, version: 1, created_at: stamp, updated_at: stamp },
      { id: APP_PUBLIC, owner_id: OTHER, kind: "trainer", title: "Публичное", schema: { blocks: [] }, is_public: true, version: 1, created_at: stamp, updated_at: stamp },
      { id: APP_PRIVATE, owner_id: OTHER, kind: "trainer", title: "Чужое", schema: { blocks: [] }, is_public: false, version: 1, created_at: stamp, updated_at: stamp },
    ],
    os_app_runs: [],
  };
  const state = { user: { id: USER, email: "student@example.com" }, tokens: [TOKEN], tables };
  state.db = makeDb({ tables, fail });
  return state;
}

async function compose(state) {
  globalThis.__MBH_APP_RUNS__ = state;
  const { default: apps } = await import("../src/routes/apps.ts");
  const app = new Hono();
  app.route("/api/v1/apps", apps);
  return app;
}

function req(method, body) {
  const headers = { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" };
  return { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
}

test("GET /:id/run: своего приложения — null до первого сохранения; чужое приватное — 404", async () => {
  const state = fakeState();
  const app = await compose(state);
  const empty = await app.request(`/api/v1/apps/${APP_OWN}/run`, req("GET"));
  assert.equal(empty.status, 200);
  assert.equal((await empty.json()).data.run, null);

  const foreign = await app.request(`/api/v1/apps/${APP_PRIVATE}/run`, req("GET"));
  assert.equal(foreign.status, 404);
  const publicApp = await app.request(`/api/v1/apps/${APP_PUBLIC}/run`, req("GET"));
  assert.equal(publicApp.status, 200, "чужое публичное приложение читаемо");
});

test("PUT /:id/run: один прогон на app+user, повторный PUT обновляет ту же строку", async () => {
  const state = fakeState();
  const app = await compose(state);
  const first = await app.request(`/api/v1/apps/${APP_OWN}/run`, req("PUT", { state: { "q1": { index: 2, correct: 1 } } }));
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.equal(firstBody.data.run.user_id, USER, "пользователь — из сессии");
  assert.equal(firstBody.data.run.app_id, APP_OWN);
  assert.deepEqual(firstBody.data.run.state, { "q1": { index: 2, correct: 1 } });
  assert.equal(state.tables.os_app_runs.length, 1);

  const second = await app.request(`/api/v1/apps/${APP_OWN}/run`, req("PUT", { state: { "q1": { index: 3, correct: 2 } } }));
  assert.equal(second.status, 200);
  assert.equal(state.tables.os_app_runs.length, 1, "дубль строки не создаётся");
  assert.deepEqual((await second.json()).data.run.state, { "q1": { index: 3, correct: 2 } });
});

test("PUT /:id/run: мусор в state → 422; запрещённые ключи HTML/JS → 422; чужое приватное → 404", async () => {
  const state = fakeState();
  const app = await compose(state);
  for (const bad of [
    { state: [] },
    { state: "text" },
    { state: { html: "<script>alert(1)</script>" } },
    { state: { nested: { onClick: "alert(1)" } } },
    {},
  ]) {
    const response = await app.request(`/api/v1/apps/${APP_OWN}/run`, req("PUT", bad));
    assert.equal(response.status, 422, JSON.stringify(bad));
    assert.equal((await response.json()).error.code, "VALIDATION_ERROR");
  }
  assert.equal(state.tables.os_app_runs.length, 0, "невалидный state не сохраняется");
  const foreign = await app.request(`/api/v1/apps/${APP_PRIVATE}/run`, req("PUT", { state: { a: 1 } }));
  assert.equal(foreign.status, 404);
});

test("таблица os_app_runs недоступна → 503 DB_UNAVAILABLE", async () => {
  const state = fakeState({ fail: new Set(["os_app_runs"]) });
  const app = await compose(state);
  const response = await app.request(`/api/v1/apps/${APP_OWN}/run`, req("GET"));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "DB_UNAVAILABLE");
  const put = await app.request(`/api/v1/apps/${APP_OWN}/run`, req("PUT", { state: { a: 1 } }));
  assert.equal(put.status, 503);
});
