/**
 * S1-A — контракт серверного прогресса аттестаций `/attestation-progress`.
 *
 * Фейковый Supabase (как в остальных контрактных тестах): один прогресс на
 * пару user+subject+slug (повторный PUT обновляет строку), валидация state
 * (только объявленные ключи, размеры), owner берётся из сессии, отсутствие
 * таблицы — 503 PROGRESS_NOT_MIGRATED, аноним — 401.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = "11111111-1111-4111-8111-111111111111";
const TOKEN = "student-token";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_ATT_PROGRESS__;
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

function makeDb({ fail = new Set() } = {}) {
  const tables = { attestation_progress: [] };
  return {
    tables,
    from(tableName) {
      const ctx = { table: tableName, op: "select", payload: null, filters: [], limit: null };
      const rowsOf = () => (tables[ctx.table] || (tables[ctx.table] = []));
      const dbError = () => ({ code: "42P01", message: `relation "${ctx.table}" does not exist` });
      const matches = (row) => ctx.filters.every(([kind, column, value]) => (kind === "eq" ? String(row[column] ?? "") === String(value ?? "") : true));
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
        return { data: rows.filter(matches).map((row) => ({ ...row })), error: null };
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
        limit(n) { ctx.limit = n; return query; },
        maybeSingle() { return single(true); },
        then(resolve, reject) { return Promise.resolve(exec()).then(resolve, reject); },
      };
      return query;
    },
  };
}

async function compose(state) {
  globalThis.__MBH_ATT_PROGRESS__ = state;
  const { default: route } = await import("../src/routes/attestation-progress.ts");
  const app = new Hono();
  app.route("/api/v1/attestation-progress", route);
  return app;
}

function req(method, body) {
  const headers = { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" };
  return { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
}

const VALID_STATE = {
  read: ["item-1"],
  correct: ["item-2"],
  tasks: [],
  checked: ["item-3"],
  answers: { "item-4": [0, 2] },
  drafts: { "item-5": "Черновик ответа…" },
};

test("GET: нет записи → пустой state; PUT создаёт и обновляет одну строку", async () => {
  const db = makeDb();
  const state = { user: { id: USER, email: "student@example.com" }, tokens: [TOKEN], db, tables: db.tables };
  const app = await compose(state);
  const empty = await app.request("/api/v1/attestation-progress?subject_slug=chemistry_organic_physical&slug=zachet", req("GET"));
  assert.equal(empty.status, 200);
  assert.deepEqual((await empty.json()).data.state, {});

  const created = await app.request("/api/v1/attestation-progress", req("PUT", {
    subject_slug: "chemistry_organic_physical",
    slug: "zachet",
    state: VALID_STATE,
  }));
  assert.equal(created.status, 200);
  assert.equal(state.tables.attestation_progress.length, 1);
  assert.equal(state.tables.attestation_progress[0].user_id, USER, "owner — из сессии");

  const updated = await app.request("/api/v1/attestation-progress", req("PUT", {
    subject_slug: "chemistry_organic_physical",
    slug: "zachet",
    state: { read: ["item-9"] },
  }));
  assert.equal(updated.status, 200);
  assert.equal(state.tables.attestation_progress.length, 1, "дубль строки не создаётся");
  assert.deepEqual(state.tables.attestation_progress[0].state, { read: ["item-9"] });

  const read = await app.request("/api/v1/attestation-progress?subject_slug=chemistry_organic_physical&slug=zachet", req("GET"));
  assert.deepEqual((await read.json()).data.state, { read: ["item-9"] });
});

test("мусор в state → 422; битые параметры → 422", async () => {
  const db = makeDb();
  const state = { user: { id: USER, email: "student@example.com" }, tokens: [TOKEN], db, tables: db.tables };
  const app = await compose(state);
  for (const bad of [
    { subject_slug: "chemistry_organic_physical", slug: "zachet", state: [] },
    { subject_slug: "chemistry_organic_physical", slug: "zachet", state: { html: "<script>" } },
    { subject_slug: "chemistry_organic_physical", slug: "zachet", state: { magic: 1 } },
    { subject_slug: "chemistry_organic_physical", slug: "zachet", state: { answers: { q: ["x"] } } },
    { subject_slug: "chemistry_organic_physical", slug: "zachet", state: { drafts: { q: 42 } } },
    { slug: "zachet", state: {} },
  ]) {
    const response = await app.request("/api/v1/attestation-progress", req("PUT", bad));
    assert.equal(response.status, 422, JSON.stringify(bad));
    assert.equal((await response.json()).error.code, "VALIDATION_ERROR");
  }
  const badGet = await app.request("/api/v1/attestation-progress?subject_slug=Химия&slug=zachet", req("GET"));
  assert.equal(badGet.status, 422);
  assert.equal(state.tables.attestation_progress.length, 0, "невалидные запросы не пишут в БД");
});

test("таблицы нет → 503 PROGRESS_NOT_MIGRATED; аноним → 401", async () => {
  const db = makeDb({ fail: new Set(["attestation_progress"]) });
  const state = { user: { id: USER, email: "student@example.com" }, tokens: [TOKEN], db, tables: db.tables };
  const app = await compose(state);
  const get = await app.request("/api/v1/attestation-progress?subject_slug=histology&slug=kolok1", req("GET"));
  assert.equal(get.status, 503);
  assert.equal((await get.json()).error.code, "PROGRESS_NOT_MIGRATED");
  const put = await app.request("/api/v1/attestation-progress", req("PUT", { subject_slug: "histology", slug: "kolok1", state: {} }));
  assert.equal(put.status, 503);

  const anon = await app.request("/api/v1/attestation-progress?subject_slug=histology&slug=kolok1", { method: "GET" });
  assert.equal(anon.status, 401);
});
