/**
 * pack-320: тренажёрка не читает архивный вопрос в /hooks и POST /answer.
 *
 * GET /hooks отдавал текст архивного вопроса-крючка (is_hook=true,
 * is_published=true, archived_at != null), а POST /answer по id архивного
 * вопроса проверял ответ и при revealAnswers отдавал эталон.
 *
 * Настоящий Hono и настоящий routes/questions-practice.ts; подменены только
 * middleware/auth и lib/supabase.
 *
 * Run: node --test test/practice-archived-leaks.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";

const { registerHooks } = await import("node:module");
const { Hono } = await import("hono");

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_PRACTICE__;
  if (!state.user) {
    return c.json({ ok: false, error: { code: "UNAUTHORIZED", message: "Требуется авторизация" }, requestId: "test" }, 401);
  }
  c.set("user", state.user);
  c.set("supabase", state.db);
  c.set("accessToken", "fake-access-token");
  await next();
}
export async function optionalAuth(c, next) { await requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_PRACTICE__.db; }
export function createUserClient() { return globalThis.__MBH_PRACTICE__.db; }
export function isConfigured() { return true; }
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
    if (url.endsWith("/middleware/auth.ts")) return { format: "module", shortCircuit: true, source: AUTH_STUB };
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", shortCircuit: true, source: SUPABASE_STUB };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

const USER_ID = "11111111-1111-4111-8111-111111111111";
const TOPIC_ID = "66666666-6666-4666-8666-666666666666";
const LIVE_ID = "33333333-3333-4333-8333-333333333333";
const ARCHIVED_ID = "44444444-4444-4444-8444-444444444444";
const ARCHIVED_AT = "2026-11-01T00:00:00.000Z";

const OPTIONS = [{ key: "А", label: "Верно" }, { key: "Б", label: "Неверно" }];
const LIVE_TEXT = "Живой вопрос-крючок";
const ARCHIVED_TEXT = "Архивный вопрос-крючок";

function makeTables() {
  return {
    questions: [
      {
        id: LIVE_ID, type: "single", text: LIVE_TEXT, answer: "А", options: OPTIONS,
        explanation: "Живое объяснение", topic_id: TOPIC_ID, is_hook: true,
        is_published: true, archived_at: null,
      },
      {
        id: ARCHIVED_ID, type: "single", text: ARCHIVED_TEXT, answer: "А", options: OPTIONS,
        explanation: "Архивное объяснение", topic_id: TOPIC_ID, is_hook: true,
        is_published: true, archived_at: ARCHIVED_AT,
      },
    ],
  };
}

/**
 * Фейковая база: PostgREST-семантика eq/in/is (null), limit, order.
 * Неописанные таблицы отдают пустой список (гейт эталона и события не падают).
 */
function makeDb(state) {
  const tables = state.tables;
  return {
    from(table) {
      const query = { table, filters: [], limit: null };
      const rows = tables[table] || [];
      const matches = (row) => query.filters.every(({ op, column, value }) => {
        if (op === "eq") return String(row?.[column]) === String(value);
        if (op === "in") return value.map(String).includes(String(row?.[column]));
        if (op === "is") return value === null ? row?.[column] == null : String(row?.[column]) === String(value);
        return true;
      });
      function run() {
        state.queries.push({
          table,
          filters: query.filters.map(({ op, column, value }) => `${column} ${op} ${JSON.stringify(value)}`),
          limit: query.limit,
        });
        let out = rows.filter(matches);
        if (typeof query.limit === "number") out = out.slice(0, query.limit);
        return { data: out, error: null };
      }
      const api = {
        select() { return api; },
        eq(column, value) { query.filters.push({ op: "eq", column, value }); return api; },
        in(column, value) { query.filters.push({ op: "in", column, value }); return api; },
        is(column, value) { query.filters.push({ op: "is", column, value }); return api; },
        limit(value) { query.limit = value; return api; },
        order() { return api; },
        insert() { return Promise.resolve({ data: null, error: null }); },
        upsert() { return Promise.resolve({ data: null, error: null }); },
        maybeSingle() {
          const { data, error } = run();
          return Promise.resolve({ data: data[0] ?? null, error });
        },
        then(onFulfilled, onRejected) {
          return Promise.resolve(run()).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
}

function setup() {
  const state = { queries: [], tables: makeTables(), user: { id: USER_ID, email: "student@example.test" }, db: null };
  state.db = makeDb(state);
  globalThis.__MBH_PRACTICE__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: practice } = await import("../src/routes/questions-practice.ts");
    const app = new Hono();
    app.route("/", practice);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path, { method = "GET", body } = {}) {
  const app = await compose();
  const headers = { authorization: "Bearer student-token" };
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await app.request(
    path,
    { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) },
    {},
  );
  const text = await response.text();
  let parsed = null;
  if (text) {
    try { parsed = JSON.parse(text); } catch { parsed = text; }
  }
  return { status: response.status, body: parsed, text };
}

test("GET /hooks: архивный вопрос-крючок не отдаётся, живой — отдаётся", async () => {
  const state = setup();
  const result = await request(`/hooks?topic_id=${TOPIC_ID}`);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  assert.deepEqual(result.body.data.items.map((item) => item.id), [LIVE_ID]);
  assert.equal(result.text.includes(ARCHIVED_TEXT), false, "текст архивного крючка не ушёл");
  assert.equal(result.text.includes(LIVE_TEXT), true, "живой крючок на месте");
  const query = state.queries.find((item) => item.table === "questions");
  assert.ok(query, "чтение questions было");
  assert.ok(query.filters.includes("archived_at is null"), JSON.stringify(query.filters));
});

test("POST /answer: архивный вопрос по id — 404 NOT_FOUND, эталон не уходит", async () => {
  const state = setup();
  const result = await request("/answer", {
    method: "POST",
    body: { question_id: ARCHIVED_ID, selected_indexes: [0] },
  });
  assert.equal(result.status, 404, JSON.stringify(result.body));
  assert.equal(result.body.ok, false);
  assert.equal(result.body.error.code, "NOT_FOUND");
  assert.equal(result.text.includes(ARCHIVED_TEXT), false, "текст архивного вопроса не ушёл");
  assert.equal(result.text.includes("Архивное объяснение"), false, "эталон не раскрыт");
  const query = state.queries.find((item) => item.table === "questions");
  assert.ok(query, "чтение questions было");
  assert.ok(query.filters.includes("archived_at is null"), JSON.stringify(query.filters));
});

test("POST /answer: живой вопрос отвечает как раньше (200, ответ проверяется)", async () => {
  setup();
  const result = await request("/answer", {
    method: "POST",
    body: { question_id: LIVE_ID, selected_indexes: [0] },
  });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  assert.equal(result.body.data.question_id, LIVE_ID);
  assert.equal(result.body.data.is_correct, true);
  assert.equal(result.body.data.status, "completed");
});
