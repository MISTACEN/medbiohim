/**
 * pack-315: самопроверка mini-quiz читает вопрос по id.
 *
 * POST /questions/mini-quiz/check брал строку `.eq("id", questionId).eq("is_published", true)`
 * без `archived_at is null`, поэтому по id архивного вопроса (он бывает
 * `is_published=true`) отвечал и показывал его разбор. Теперь архивный вопрос
 * не находится — 404 NOT_FOUND, а живой отвечает как раньше.
 *
 * Настоящий Hono и настоящий routes/questions.ts; подменены только
 * middleware/auth и lib/supabase.
 *
 * Run: node --test test/mini-quiz-archived.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";

const { registerHooks } = await import("node:module");
const { Hono } = await import("hono");

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_MINIQUIZ__;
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
export function createServiceClient() { return globalThis.__MBH_MINIQUIZ__.db; }
export function createUserClient() { return globalThis.__MBH_MINIQUIZ__.db; }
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
const SUBJECT_ID = "22222222-2222-4222-8222-222222222222";
const LIVE_ID = "33333333-3333-4333-8333-333333333333";
const ARCHIVED_ID = "44444444-4444-4444-8444-444444444444";

const LIVE_ROW = {
  id: LIVE_ID, type: "single", text: "Живой вопрос", answer: "А",
  options: [{ key: "А", label: "Верно" }, { key: "Б", label: "Неверно" }],
  is_published: true, archived_at: null, subject_id: SUBJECT_ID,
};
const ARCHIVED_ROW = {
  id: ARCHIVED_ID, type: "single", text: "Архивный вопрос", answer: "А",
  options: [{ key: "А", label: "Верно" }, { key: "Б", label: "Неверно" }],
  is_published: true, archived_at: "2026-11-01T00:00:00.000Z", subject_id: SUBJECT_ID,
};

/**
 * Фейковая база: PostgREST-семантика фильтров eq/in/is (null) и limit.
 * Неописанные таблицы отдают пустой список (гейт эталона не падает на них).
 */
function makeDb(state) {
  const tables = { questions: [LIVE_ROW, ARCHIVED_ROW] };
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
  const state = { queries: [], user: { id: USER_ID, email: "student@example.test" }, db: null };
  state.db = makeDb(state);
  globalThis.__MBH_MINIQUIZ__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: questions } = await import("../src/routes/questions.ts");
    const app = new Hono();
    app.route("/", questions);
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
  return { status: response.status, body: parsed };
}

test("POST /mini-quiz/check: архивный вопрос по id — 404 NOT_FOUND, эталон не уходит", async () => {
  const state = setup();
  const result = await request("/mini-quiz/check", {
    method: "POST",
    body: { question_id: ARCHIVED_ID, selected_indexes: [0] },
  });
  assert.equal(result.status, 404);
  assert.equal(result.body.ok, false);
  assert.equal(result.body.error.code, "NOT_FOUND");
  assert.equal(JSON.stringify(result.body).includes("Архивный вопрос"), false);
  assert.equal(JSON.stringify(result.body).includes("Верно"), false, "варианты ответа не раскрыты");
  // Фильтр архива ушёл в запрос явно.
  const query = state.queries.find((item) => item.table === "questions");
  assert.ok(query, "чтение questions было");
  assert.ok(query.filters.includes('archived_at is null'), JSON.stringify(query.filters));
});

test("POST /mini-quiz/check: живой вопрос отвечает как раньше (200)", async () => {
  setup();
  const result = await request("/mini-quiz/check", {
    method: "POST",
    body: { question_id: LIVE_ID, selected_indexes: [0] },
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.ok, true);
  assert.equal(result.body.data.is_correct, true);
});

test("GET /mini-quiz: архивный вопрос не выдаётся вместе с живым", async () => {
  const state = setup();
  const result = await request(
    `/mini-quiz?subject_id=${SUBJECT_ID}&ids=${LIVE_ID},${ARCHIVED_ID}`,
  );
  assert.equal(result.status, 200);
  assert.equal(result.body.ok, true);
  assert.deepEqual(result.body.data.items.map((item) => item.id), [LIVE_ID]);
  const query = state.queries.find((item) => item.table === "questions");
  assert.ok(query);
  assert.ok(query.filters.includes('archived_at is null'), JSON.stringify(query.filters));
});
