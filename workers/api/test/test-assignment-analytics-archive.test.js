/**
 * pack-314: аналитика назначенного теста не показывает архивные и
 * неопубликованные вопросы.
 *
 * Дефект (найден pack-308): запрос `test_questions ... question:questions(id,text)`
 * не фильтровал вопросы по публикации и архиву. В прод-БД сотни связей с
 * архивными вопросами, и преподаватель видел в аналитике строки по вопросам,
 * которых студенты уже не получают (с нулевым прогрессом).
 *
 * Тест поведенческий: поднимается настоящий Hono-роутер
 * `src/routes/teacher/assigned-tests/04-analytics.ts`, подменены только
 * `middleware/auth` (фиктивный преподаватель) и `lib/supabase` (фейковый клиент
 * вместо сети). Проверяем:
 *  - «2 живых + 1 архивный вопрос» → items только по 2 живым, порядок без дыры,
 *    ответы запрашиваются только по живым вопросам;
 *  - только архивные/неопубликованные → прежний пустой ответ
 *    `ok({ test_title, items: [] })` и ни одного запроса результатов.
 *
 * Run: node --test test/test-assignment-analytics-archive.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "teacher@example.test" };
const ASSIGNMENT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TEST_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const STUDENT_ID = "22222222-2222-4222-8222-222222222222";
const LIVE_1 = "33333333-3333-4333-8333-333333333331";
const ARCHIVED = "33333333-3333-4333-8333-333333333332";
const LIVE_2 = "33333333-3333-4333-8333-333333333333";
const DRAFT = "33333333-3333-4333-8333-333333333334";
const TEST_TITLE = "Эмбриология";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_TEACHER_ANALYTICS__;
  c.set("user", state.user);
  c.set("accessToken", "fake-access-token");
  c.set("supabase", state.db);
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_TEACHER_ANALYTICS__.db; }
export function createUserClient() { return globalThis.__MBH_TEACHER_ANALYTICS__.db; }
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() { return null; }
export function isConfigured() { return true; }
export async function verifyBearerUser() { return null; }
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* fall through to the real resolver */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/middleware/auth.ts")) {
      return { format: "module", source: AUTH_STUB, shortCircuit: true };
    }
    if (url.endsWith("/lib/supabase.ts")) {
      return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/** Мини-двойник Supabase: eq/in/is/not, order, limit, maybeSingle + журнал запросов. */
function makeDb(tables) {
  const queries = [];

  function valueAt(row, column) {
    if (row == null) return undefined;
    if (column in row) return row[column];
    let current = row;
    for (const part of column.split(".")) {
      if (current == null) return undefined;
      current = current[part];
    }
    return current;
  }

  function from(table) {
    const query = { table, columns: null, filters: [], ordering: null, limit: null };

    function matched() {
      let rows = (tables[table] || []).slice();
      for (const [op, column, value] of query.filters) {
        if (op === "eq") rows = rows.filter((row) => String(valueAt(row, column)) === String(value));
        else if (op === "in") rows = rows.filter((row) => (value || []).map(String).includes(String(valueAt(row, column))));
        else if (op === "is") rows = rows.filter((row) => valueAt(row, column) == value);
        else if (op === "not_is") rows = rows.filter((row) => valueAt(row, column) != value);
      }
      if (query.ordering) {
        const { column, ascending } = query.ordering;
        rows.sort((a, b) => {
          const left = valueAt(a, column);
          const right = valueAt(b, column);
          if (left === right) return 0;
          return (left < right ? -1 : 1) * (ascending ? 1 : -1);
        });
      }
      return typeof query.limit === "number" ? rows.slice(0, query.limit) : rows;
    }

    function run(single) {
      const rows = matched();
      queries.push({
        table,
        columns: query.columns,
        filters: query.filters.map(([op, column, value]) => ({ op, column, value })),
        ordering: query.ordering,
        limit: query.limit,
        single,
      });
      return single ? { data: rows[0] ?? null, error: null } : { data: rows, error: null };
    }

    const api = {
      select(columns) { query.columns = columns; return api; },
      eq(column, value) { query.filters.push(["eq", column, value]); return api; },
      in(column, values) { query.filters.push(["in", column, values]); return api; },
      is(column, value) { query.filters.push(["is", column, value]); return api; },
      not(column, operator, value) {
        query.filters.push([operator === "is" ? "not_is" : "not", column, value]);
        return api;
      },
      order(column, options = {}) {
        query.ordering = { column, ascending: options.ascending !== false };
        return api;
      },
      limit(value) { query.limit = value; return api; },
      maybeSingle() { return Promise.resolve(run(true)); },
      then(onFulfilled, onRejected) { return Promise.resolve(run(false)).then(onFulfilled, onRejected); },
    };
    return api;
  }

  return { from, queries };
}

/** Свежие таблицы на каждый тест; меняется только список связей test_questions. */
function setup({ links }) {
  const tables = {
    user_roles: [{ user_id: USER.id, roles: [{ code: "teacher" }] }],
    tests: [{ id: TEST_ID, created_by: USER.id }],
    test_assignments: [{
      id: ASSIGNMENT_ID,
      test_id: TEST_ID,
      group_id: null,
      teacher_id: USER.id,
      tests: { title: TEST_TITLE },
      test_assignment_students: [{ student_id: STUDENT_ID }],
    }],
    test_questions: links,
    group_memberships: [],
    test_preparation_results: [
      {
        test_id: TEST_ID,
        question_id: LIVE_1,
        user_id: STUDENT_ID,
        is_correct: true,
        answered_at: "2026-12-20T10:00:00.000Z",
        test_preparation_sessions: { experience: "exam" },
      },
      {
        test_id: TEST_ID,
        question_id: ARCHIVED,
        user_id: STUDENT_ID,
        is_correct: true,
        answered_at: "2026-12-20T10:00:00.000Z",
        test_preparation_sessions: { experience: "exam" },
      },
    ],
  };
  const db = makeDb(tables);
  const state = { user: USER, db };
  globalThis.__MBH_TEACHER_ANALYTICS__ = state;
  return state;
}

let appPromise = null;
async function composeApp() {
  if (!appPromise) {
    const { registerAnalyticsRoutes } = await import("../src/routes/teacher/assigned-tests/04-analytics.ts");
    const teacher = new Hono();
    registerAnalyticsRoutes(teacher);
    const app = new Hono();
    app.route("/api/v1/teacher", teacher);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

function analyticsRequest(app) {
  return app.request(`/api/v1/teacher/test-assignments/${ASSIGNMENT_ID}/analytics`, { method: "GET" });
}

test("pack-314: 2 живых + 1 архивный вопрос → items только по 2 живым", async () => {
  const state = setup({
    links: [
      { order_index: 0, test_id: TEST_ID, question: { id: LIVE_1, text: "Живой вопрос 1", is_published: true, archived_at: null } },
      { order_index: 1, test_id: TEST_ID, question: { id: ARCHIVED, text: "Архивный вопрос", is_published: true, archived_at: "2026-11-01T00:00:00.000Z" } },
      { order_index: 2, test_id: TEST_ID, question: { id: LIVE_2, text: "Живой вопрос 2", is_published: true, archived_at: null } },
    ],
  });
  const app = await composeApp();
  const response = await analyticsRequest(app);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.test_title, TEST_TITLE);

  // Только живые вопросы, архивный не попал ни в items, ни в текст.
  assert.deepEqual(body.data.items.map((item) => item.question_id), [LIVE_1, LIVE_2]);
  assert.deepEqual(body.data.items.map((item) => item.order), [1, 2], "нумерация без дыры от архивного вопроса");
  assert.ok(!body.data.items.some((item) => item.question_id === ARCHIVED));
  assert.ok(!JSON.stringify(body.data.items).includes("Архивный вопрос"));
  assert.equal(body.data.items[0].text, "Живой вопрос 1");
  assert.equal(body.data.items[0].answered, 1);
  assert.equal(body.data.items[1].text, "Живой вопрос 2");
  assert.equal(body.data.items[1].answered, 0);
  assert.equal(body.data.unique_students, 1);

  // SELECT связей запрашивает признаки жизни вопроса.
  const linksQuery = state.db.queries.find((q) => q.table === "test_questions");
  assert.ok(linksQuery, "test_questions читается");
  assert.match(String(linksQuery.columns), /question:questions\([^)]*is_published/);
  assert.match(String(linksQuery.columns), /question:questions\([^)]*archived_at/);

  // Ответы читаются только по живым вопросам: архивный id в фильтр не попал.
  const resultsQuery = state.db.queries.find((q) => q.table === "test_preparation_results");
  assert.ok(resultsQuery, "результаты читаются по живым вопросам");
  const questionFilter = resultsQuery.filters.find((f) => f.op === "in" && f.column === "question_id");
  assert.ok(questionFilter, "запрос результатов фильтруется по question_id");
  assert.deepEqual(questionFilter.value.map(String), [LIVE_1, LIVE_2]);
});

test("pack-314: только архивные и неопубликованные → ok({test_title, items: []})", async () => {
  const state = setup({
    links: [
      { order_index: 0, test_id: TEST_ID, question: { id: ARCHIVED, text: "Архивный вопрос", is_published: true, archived_at: "2026-11-01T00:00:00.000Z" } },
      { order_index: 1, test_id: TEST_ID, question: { id: DRAFT, text: "Черновик", is_published: false, archived_at: null } },
    ],
  });
  const app = await composeApp();
  const response = await analyticsRequest(app);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.deepEqual(body.data, { test_title: TEST_TITLE, items: [] });
  assert.equal(
    state.db.queries.some((q) => q.table === "test_preparation_results"),
    false,
    "по пустому списку живых вопросов результаты не запрашиваются",
  );
});
