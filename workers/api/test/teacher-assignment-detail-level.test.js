/**
 * pack-364 (TEACHER-DETAIL-EXPORT, GAP-2): экспорт и аналитика назначенного
 * теста учитывают detail_level преподавателя.
 *
 * Миграция 20261107130000_result_detail_levels: уровень 4 — «полный отчёт:
 * история попыток, аналитика, экспорт», «экспорт разрешён только с уровнем 4».
 * До правки оба маршрута проверяли только capability, своё назначение и
 * canSeeTestResults — преподаватель с уровнем 1–3 получал полную ведомость CSV
 * и аналитику. Теперь при уровне < 4 — 403 FORBIDDEN, при уровне 4 (и при
 * отсутствии строк teacher_assignments — прежний дефолт 4) — как раньше.
 *
 * Тест поведенческий: поднимается настоящий Hono-роутер с
 * 04-analytics.ts и 05-export.ts; подменены только middleware/auth и
 * lib/supabase (фейковая PostgREST-база вместо сети).
 *
 * Run: node --test test/teacher-assignment-detail-level.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "teacher@example.test" };
const ASSIGNMENT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TEST_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const GROUP_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const STUDENT_ID = "22222222-2222-4222-8222-222222222222";
const QUESTION_ID = "33333333-3333-4333-8333-333333333331";
const TEST_TITLE = "Histology";
const GROUP_NAME = "Гистология 101";
const STUDENT_NAME = "Иванов Иван";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_TEACHER_DETAIL__;
  c.set("user", state.user);
  c.set("accessToken", "fake-access-token");
  c.set("supabase", state.db);
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_TEACHER_DETAIL__.db; }
export function createUserClient() { return globalThis.__MBH_TEACHER_DETAIL__.db; }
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
        /* обычный резолвер попробует сам */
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

/** Свежие таблицы на каждый тест; меняется только detail_level преподавателя. */
function setup({ detailLevels }) {
  const tables = {
    user_roles: [{ user_id: USER.id, roles: [{ code: "teacher" }] }],
    tests: [{ id: TEST_ID, created_by: USER.id, title: TEST_TITLE }],
    test_assignments: [{
      id: ASSIGNMENT_ID,
      test_id: TEST_ID,
      group_id: GROUP_ID,
      teacher_id: USER.id,
      tests: { title: TEST_TITLE },
      groups: { name: GROUP_NAME, code: "HIST-101" },
      test_assignment_students: [],
    }],
    teacher_assignments: detailLevels.map((level) => ({
      id: `dddddddd-dddd-4ddd-8ddd-${String(level).padStart(12, "0")}`,
      teacher_id: USER.id,
      group_id: GROUP_ID,
      student_id: null,
      detail_level: level,
    })),
    group_memberships: [{ group_id: GROUP_ID, user_id: STUDENT_ID, is_active: true }],
    users: [
      { id: STUDENT_ID, full_name: STUDENT_NAME, display_name: null, email: "student@example.test" },
      { id: USER.id, full_name: "Преподаватель Тестов", display_name: null, email: "teacher@example.test" },
    ],
    test_attempts: [{
      test_id: TEST_ID,
      user_id: STUDENT_ID,
      percent: 80,
      status: "submitted",
      finished_at: "2026-12-20T10:00:00.000Z",
    }],
    test_questions: [{
      order_index: 0,
      test_id: TEST_ID,
      question: { id: QUESTION_ID, text: "Вопрос про эпителий", is_published: true, archived_at: null },
    }],
    test_preparation_results: [{
      test_id: TEST_ID,
      question_id: QUESTION_ID,
      user_id: STUDENT_ID,
      is_correct: true,
      answered_at: "2026-12-20T10:00:00.000Z",
      session_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      test_preparation_sessions: { experience: "exam" },
    }],
  };
  const db = makeDb(tables);
  const state = { user: USER, db };
  globalThis.__MBH_TEACHER_DETAIL__ = state;
  return state;
}

let appPromise = null;
async function composeApp() {
  if (!appPromise) {
    const { registerAnalyticsRoutes } = await import("../src/routes/teacher/assigned-tests/04-analytics.ts");
    const { registerExportRoutes } = await import("../src/routes/teacher/assigned-tests/05-export.ts");
    const teacher = new Hono();
    registerAnalyticsRoutes(teacher);
    registerExportRoutes(teacher);
    const app = new Hono();
    app.route("/api/v1/teacher", teacher);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

function exportRequest(app) {
  return app.request(`/api/v1/teacher/test-assignments/${ASSIGNMENT_ID}/export`, { method: "GET" });
}
function analyticsRequest(app) {
  return app.request(`/api/v1/teacher/test-assignments/${ASSIGNMENT_ID}/analytics`, { method: "GET" });
}

test("уровень 2 → экспорт 403 FORBIDDEN, CSV не собирается", async () => {
  const state = setup({ detailLevels: [2] });
  const app = await composeApp();
  const response = await exportRequest(app);
  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "FORBIDDEN");
  assert.match(body.error.message, /уровне детализации 4/);
  assert.doesNotMatch(String(response.headers.get("content-type") || ""), /text\/csv/);
  assert.equal(state.db.queries.some((q) => q.table === "test_attempts"), false, "ведомость не собирается");
  assert.equal(state.db.queries.some((q) => q.table === "test_preparation_results"), false, "результаты не читаются");
  assert.equal(state.db.queries.some((q) => q.table === "users"), false, "ФИО студентов не читаются");
  const levelQuery = state.db.queries.find((q) => q.table === "teacher_assignments");
  assert.ok(levelQuery, "detail_level читается из teacher_assignments");
  assert.match(String(levelQuery.columns), /detail_level/);
});

test("уровень 4 → экспорт 200 и CSV с ведомостью", async () => {
  setup({ detailLevels: [4] });
  const app = await composeApp();
  const response = await exportRequest(app);
  assert.equal(response.status, 200);
  assert.match(String(response.headers.get("content-type") || ""), /text\/csv/);
  const csv = await response.text();
  assert.match(csv, /ФИО;Группа;Попыток;Лучший результат %;Последняя сдача/);
  assert.ok(csv.includes(STUDENT_NAME), "студент в ведомости");
  assert.match(csv, /;2;100;/, "попытка + полное тестирование, лучший результат 100");
  assert.match(csv, /Выгрузил:/, "водяной знак на месте");
});

test("уровень 2 → аналитика 403 FORBIDDEN, результаты не читаются", async () => {
  const state = setup({ detailLevels: [2] });
  const app = await composeApp();
  const response = await analyticsRequest(app);
  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "FORBIDDEN");
  assert.match(body.error.message, /уровне детализации 4/);
  assert.equal(state.db.queries.some((q) => q.table === "test_questions"), false, "вопросы не читаются");
  assert.equal(state.db.queries.some((q) => q.table === "test_preparation_results"), false, "ответы не читаются");
  const levelQuery = state.db.queries.find((q) => q.table === "teacher_assignments");
  assert.ok(levelQuery, "detail_level читается из teacher_assignments");
  assert.match(String(levelQuery.columns), /detail_level/);
});

test("уровень 4 → аналитика 200 и items по живому вопросу", async () => {
  setup({ detailLevels: [4] });
  const app = await composeApp();
  const response = await analyticsRequest(app);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.test_title, TEST_TITLE);
  assert.deepEqual(body.data.items.map((item) => item.question_id), [QUESTION_ID]);
  assert.equal(body.data.items[0].answered, 1);
  assert.equal(body.data.items[0].correct, 1);
  assert.equal(body.data.unique_students, 1);
});

test("нет строк teacher_assignments → прежний дефолт 4 (fail-open)", async () => {
  setup({ detailLevels: [] });
  const app = await composeApp();
  const exportResponse = await exportRequest(app);
  assert.equal(exportResponse.status, 200);
  const analyticsResponse = await analyticsRequest(app);
  assert.equal(analyticsResponse.status, 200);
});
