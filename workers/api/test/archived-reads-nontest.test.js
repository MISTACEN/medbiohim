/**
 * pack-318: чтения вопросов вне тестов не раскрывают архив.
 *
 * Три маршрута брали `questions` без `archived_at is null`:
 *  - GET /confidence — `total` по теме считал архивный вопрос, а список
 *    состояний включал архивные и неопубликованные;
 *  - GET /favorites — в подсказке закладки показывался текст архивного вопроса;
 *  - GET /notes — то же в подсказке заметки.
 *
 * Настоящие Hono и routes/questions-confidence.ts, favorites.ts, notes.ts;
 * подменены только middleware/auth и lib/supabase.
 *
 * Run: node --test test/archived-reads-nontest.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_READS__;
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
export function createServiceClient() { return globalThis.__MBH_READS__.db; }
export function createUserClient() { return globalThis.__MBH_READS__.db; }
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
const TOPIC_ID = "66666666-6666-4666-8666-666666666666";
const LIVE_ID = "33333333-3333-4333-8333-333333333333";
const ARCHIVED_ID = "44444444-4444-4444-8444-444444444444";
const DRAFT_ID = "55555555-5555-4555-8555-555555555555";
const NOTE_LIVE_ID = "77777777-7777-4777-8777-777777777777";
const NOTE_ARCHIVED_ID = "88888888-8888-4888-8888-888888888888";
const ARCHIVED_AT = "2026-11-01T00:00:00.000Z";

const LIVE_TEXT = "Живой вопрос про почки";
const ARCHIVED_TEXT = "Архивный вопрос про печень";
const DRAFT_TEXT = "Черновой вопрос про сердце";

function makeTables() {
  return {
    questions: [
      { id: LIVE_ID, text: LIVE_TEXT, subject_id: SUBJECT_ID, topic_id: TOPIC_ID, is_published: true, archived_at: null },
      { id: ARCHIVED_ID, text: ARCHIVED_TEXT, subject_id: SUBJECT_ID, topic_id: TOPIC_ID, is_published: true, archived_at: ARCHIVED_AT },
      { id: DRAFT_ID, text: DRAFT_TEXT, subject_id: SUBJECT_ID, topic_id: TOPIC_ID, is_published: false, archived_at: null },
    ],
    user_question_states: [
      { question_id: LIVE_ID, user_id: USER_ID, confidence: "recognize", questions: { topic_id: TOPIC_ID, is_published: true, archived_at: null } },
      { question_id: ARCHIVED_ID, user_id: USER_ID, confidence: "reproduce", questions: { topic_id: TOPIC_ID, is_published: true, archived_at: ARCHIVED_AT } },
      { question_id: DRAFT_ID, user_id: USER_ID, confidence: "apply", questions: { topic_id: TOPIC_ID, is_published: false, archived_at: null } },
    ],
    favorites: [
      { target_type: "question", target_id: LIVE_ID, created_at: "2026-12-01T10:00:00.000Z" },
      { target_type: "question", target_id: ARCHIVED_ID, created_at: "2026-12-02T10:00:00.000Z" },
    ],
    notes: [
      { id: NOTE_LIVE_ID, user_id: USER_ID, target_type: "question", target_id: LIVE_ID, text: "заметка к живому", created_at: "2026-12-01T10:00:00.000Z", updated_at: "2026-12-01T10:00:00.000Z" },
      { id: NOTE_ARCHIVED_ID, user_id: USER_ID, target_type: "question", target_id: ARCHIVED_ID, text: "заметка к архивному", created_at: "2026-12-02T10:00:00.000Z", updated_at: "2026-12-02T10:00:00.000Z" },
    ],
  };
}

/** Значение колонки, в том числе вложенной (`questions.topic_id` у `!inner`). */
function pick(row, column) {
  return column.split(".").reduce((acc, key) => (acc == null ? acc : acc[key]), row);
}

/**
 * Фейковая база: PostgREST-семантика eq/in/is (null), limit, order и
 * `{ count: "exact", head: true }`. Вложенные колонки читаются по точке.
 */
function makeDb(state) {
  const tables = state.tables;
  return {
    from(table) {
      const query = { table, filters: [], limit: null, head: false };
      const rows = tables[table] || [];
      const matches = (row) => query.filters.every(({ op, column, value }) => {
        const got = pick(row, column);
        if (op === "eq") return String(got) === String(value);
        if (op === "in") return value.map(String).includes(String(got));
        if (op === "is") return value === null ? got == null : String(got) === String(value);
        return true;
      });
      function run() {
        state.queries.push({
          table,
          head: query.head,
          filters: query.filters.map(({ op, column, value }) => `${column} ${op} ${JSON.stringify(value)}`),
        });
        let out = rows.filter(matches);
        if (typeof query.limit === "number") out = out.slice(0, query.limit);
        if (query.head) return { data: null, error: null, count: out.length };
        return { data: out, error: null, count: out.length };
      }
      const api = {
        select(_columns, options) { query.head = Boolean(options?.head); return api; },
        eq(column, value) { query.filters.push({ op: "eq", column, value }); return api; },
        in(column, value) { query.filters.push({ op: "in", column, value }); return api; },
        is(column, value) { query.filters.push({ op: "is", column, value }); return api; },
        limit(value) { query.limit = value; return api; },
        order() { return api; },
        maybeSingle() {
          const result = run();
          return Promise.resolve({ data: (result.data || [])[0] ?? null, error: result.error });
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
  globalThis.__MBH_READS__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const [{ default: confidence }, { default: favorites }, { default: notes }] = await Promise.all([
      import("../src/routes/questions-confidence.ts"),
      import("../src/routes/favorites.ts"),
      import("../src/routes/notes.ts"),
    ]);
    const app = new Hono();
    app.route("/", confidence);
    app.route("/favorites", favorites);
    app.route("/notes", notes);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path, { method = "GET" } = {}) {
  const app = await compose();
  const response = await app.request(path, { method, headers: { authorization: "Bearer student-token" } }, {});
  const text = await response.text();
  let parsed = null;
  if (text) {
    try { parsed = JSON.parse(text); } catch { parsed = text; }
  }
  return { status: response.status, body: parsed, text };
}

test("GET /confidence: total и состояния не считают архивный/неопубликованный вопрос", async () => {
  const state = setup();
  const result = await request(`/confidence?topic_id=${TOPIC_ID}`);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  const data = result.body.data;
  // В теме три вопроса: живой, архивный (is_published=true), черновик.
  assert.equal(data.total, 1, "в знаменателе только живой вопрос");
  assert.equal(data.recognition, 1, "состояние живого вопроса");
  assert.equal(data.reproduction, 0, "состояние архивного не считается");
  assert.equal(data.application, 0, "состояние неопубликованного не считается");
  assert.equal(data.solved, 1);

  const countQuery = state.queries.find((q) => q.table === "questions" && q.head);
  assert.ok(countQuery, "COUNT по questions был");
  assert.ok(countQuery.filters.includes("archived_at is null"), JSON.stringify(countQuery.filters));

  const stateQuery = state.queries.find((q) => q.table === "user_question_states");
  assert.ok(stateQuery, "чтение состояний было");
  assert.ok(stateQuery.filters.includes("questions.is_published eq true"), JSON.stringify(stateQuery.filters));
  assert.ok(stateQuery.filters.includes("questions.archived_at is null"), JSON.stringify(stateQuery.filters));
});

test("GET /favorites: архивный вопрос не отдаёт текст, живой — как раньше", async () => {
  const state = setup();
  const result = await request("/favorites");
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  const items = result.body.data.items;
  const live = items.find((item) => item.target_id === LIVE_ID);
  const archived = items.find((item) => item.target_id === ARCHIVED_ID);
  assert.ok(live && archived, "обе закладки на месте");
  assert.equal(live.title, LIVE_TEXT);
  assert.equal(live.missing, false);
  assert.equal(archived.title, null, "у архивного заголовка нет");
  assert.equal(archived.href, null);
  assert.equal(archived.missing, true);
  assert.equal(result.text.includes(ARCHIVED_TEXT), false, "текст архивного вопроса не ушёл");
  assert.equal(result.text.includes(DRAFT_TEXT), false);

  const questionsQuery = state.queries.find((q) => q.table === "questions");
  assert.ok(questionsQuery, "чтение questions было");
  assert.ok(questionsQuery.filters.includes("is_published eq true"), JSON.stringify(questionsQuery.filters));
  assert.ok(questionsQuery.filters.includes("archived_at is null"), JSON.stringify(questionsQuery.filters));
});

test("GET /notes: архивный вопрос не отдаёт текст в подсказке заметки", async () => {
  const state = setup();
  const result = await request("/notes");
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  const items = result.body.data.items;
  const live = items.find((item) => item.id === NOTE_LIVE_ID);
  const archived = items.find((item) => item.id === NOTE_ARCHIVED_ID);
  assert.ok(live && archived, "обе заметки на месте");
  assert.equal(live.title, LIVE_TEXT);
  assert.equal(live.href, `/practice?subject_id=${SUBJECT_ID}`);
  assert.equal(archived.title, null, "у архивного заголовка нет");
  assert.equal(archived.href, null);
  assert.equal(result.text.includes(ARCHIVED_TEXT), false, "текст архивного вопроса не ушёл");
  assert.equal(archived.text, "заметка к архивному", "своя заметка остаётся видна");

  const questionsQuery = state.queries.find((q) => q.table === "questions");
  assert.ok(questionsQuery, "чтение questions было");
  assert.ok(questionsQuery.filters.includes("is_published eq true"), JSON.stringify(questionsQuery.filters));
  assert.ok(questionsQuery.filters.includes("archived_at is null"), JSON.stringify(questionsQuery.filters));
});
