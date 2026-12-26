/**
 * wave61 TEACHER-AUDIT-ACCESS: минимальный аудит доступа преподавателя к
 * данным студентов (кто, маршрут, студент, время).
 *
 * Проверяем:
 *  - lib/teacher-audit.ts: auditTeacherAccess пишет строку в
 *    public.teacher_access_audit через service-клиент, отдаёт запись в
 *    waitUntil, не пишет без actor, не бросает при отсутствии service и при
 *    любой ошибке insert;
 *  - маршруты: GET /teacher/students (list), /students/:id/attempts (detail),
 *    /students/:id/test/:testId/answers (breakdown),
 *    /teacher/assignments, /teacher/review/open-answers — по одной строке
 *    аудита на успешный запрос; ошибка insert не ломает ответ (200),
 *    отказ в доступе (403) строку не пишет.
 *
 * Настоящие Hono и routes/teacher/*.ts; подменены middleware/auth и
 * lib/supabase (фейковая PostgREST-база, insert перехватывается в state.inserts).
 *
 * Run: node --test test/teacher-access-audit.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_TEACHER_AUDIT__;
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
export function createServiceClient() {
  const state = globalThis.__MBH_TEACHER_AUDIT__;
  return state.serviceNull ? null : state.db;
}
export function createUserClient() { return globalThis.__MBH_TEACHER_AUDIT__.db; }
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

const TEACHER_ID = "11111111-1111-4111-8111-111111111111";
const STUDENT_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_STUDENT_ID = "99999999-9999-4999-8999-999999999999";
const GROUP_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TEST_ID = "33333333-3333-4333-8333-333333333333";
const QUESTION_ID = "44444444-4444-4444-8444-444444444444";
const STUDENT_NAME = "Иванов Иван";
const TEST_TITLE = "Тест по физиологии";

function pick(row, column) {
  return column.split(".").reduce((acc, key) => (acc == null ? acc : acc[key]), row);
}

/**
 * Фейковая PostgREST-база: select/eq/in/is/not/order/limit/maybeSingle,
 * from().insert() перехватывается в state.inserts; режим отказа insert —
 * state.insertMode: ok | error | throw | reject.
 */
function makeDb(state) {
  function from(table) {
    const query = { table, columns: "", filters: [], ordering: null, limit: null };

    function matched() {
      let rows = (state.tables[table] || []).slice();
      for (const { op, column, value } of query.filters) {
        if (op === "eq") rows = rows.filter((row) => String(pick(row, column)) === String(value));
        else if (op === "in") rows = rows.filter((row) => (value || []).map(String).includes(String(pick(row, column))));
        else if (op === "is") rows = rows.filter((row) => (value === null ? pick(row, column) == null : String(pick(row, column)) === String(value)));
      }
      if (query.ordering) {
        const { column, ascending } = query.ordering;
        rows.sort((a, b) => {
          const left = pick(a, column);
          const right = pick(b, column);
          if (left === right) return 0;
          return (left < right ? -1 : 1) * (ascending ? 1 : -1);
        });
      }
      return typeof query.limit === "number" ? rows.slice(0, query.limit) : rows;
    }

    function run() {
      state.queries.push({
        table,
        columns: query.columns,
        filters: query.filters.map(({ op, column, value }) => `${column} ${op} ${JSON.stringify(value)}`),
      });
      return { data: matched(), error: null };
    }

    const api = {
      select(columns) { query.columns = String(columns || "*"); return api; },
      eq(column, value) { query.filters.push({ op: "eq", column, value }); return api; },
      in(column, value) { query.filters.push({ op: "in", column, value }); return api; },
      is(column, value) { query.filters.push({ op: "is", column, value }); return api; },
      not() { return api; },
      order(column, options = {}) { query.ordering = { column, ascending: options.ascending !== false }; return api; },
      limit(value) { query.limit = value; return api; },
      maybeSingle() {
        const result = run();
        return Promise.resolve({ data: result.data[0] ?? null, error: null });
      },
      insert(row) {
        state.inserts.push({ table, row });
        const mode = state.insertMode || "ok";
        if (mode === "throw") throw new Error("insert threw");
        if (mode === "reject") return Promise.reject(new Error("insert rejected"));
        if (mode === "error") return Promise.resolve({ data: null, error: { message: "insert error" } });
        return Promise.resolve({ data: null, error: null });
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve(run()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return { from };
}

function baseTables() {
  return {
    user_roles: [{ user_id: TEACHER_ID, roles: { code: "teacher" } }],
    teacher_assignments: [{
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      teacher_id: TEACHER_ID,
      group_id: GROUP_ID,
      student_id: null,
      detail_level: 4,
      role: "teacher",
      created_by: TEACHER_ID,
      created_at: "2026-12-20T10:00:00.000Z",
    }],
    group_memberships: [{ group_id: GROUP_ID, user_id: STUDENT_ID, is_active: true, groups: { name: "Гистология 101", code: "HIST-101" } }],
    groups: [{ id: GROUP_ID, name: "Гистология 101", code: "HIST-101" }],
    users: [
      { id: STUDENT_ID, full_name: STUDENT_NAME, display_name: null, email: "student@example.test" },
      { id: TEACHER_ID, full_name: "Преподаватель Тестов", display_name: null, email: "teacher@example.test" },
    ],
    tests: [{ id: TEST_ID, created_by: TEACHER_ID, title: TEST_TITLE, archived_at: null }],
    test_attempts: [{
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      user_id: STUDENT_ID,
      test_id: TEST_ID,
      percent: 80,
      status: "submitted",
      score: 4,
      max_score: 5,
      started_at: "2026-12-20T09:00:00.000Z",
      finished_at: "2026-12-20T10:00:00.000Z",
      tests: { title: TEST_TITLE },
    }],
    questions: [{
      id: QUESTION_ID,
      text: "Вопрос про эпителий",
      answer: "Эталон",
      archived_at: null,
      is_published: true,
    }],
    test_preparation_results: [{
      id: "66666666-6666-4666-8666-666666666666",
      user_id: STUDENT_ID,
      test_id: TEST_ID,
      question_id: QUESTION_ID,
      answer_text: "мой ответ",
      is_correct: null,
      score: null,
      grading_status: "pending",
      grading_source: null,
      grading_feedback: null,
      answered_at: "2026-12-20T10:01:00.000Z",
      tests: { title: TEST_TITLE },
    }],
    test_answers: [],
  };
}

function setup({ user = { id: TEACHER_ID, email: "teacher@example.test" }, insertMode = "ok", serviceNull = false, tables } = {}) {
  const state = {
    queries: [],
    inserts: [],
    insertMode,
    serviceNull,
    user,
    tables: tables || baseTables(),
  };
  state.db = makeDb(state);
  globalThis.__MBH_TEACHER_AUDIT__ = state;
  return state;
}

function sleep(ms = 0) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function captureWarnings() {
  const warnings = [];
  const original = console.warn;
  console.warn = (...args) => warnings.push(args.map(String).join(" "));
  return {
    warnings,
    restore() { console.warn = original; },
  };
}

async function loadAuditLib() {
  return import("../src/lib/teacher-audit.ts");
}

function fakeContext({ user, path = "/api/v1/teacher/students", executionCtx } = {}) {
  return {
    env: {},
    req: { path },
    get executionCtx() {
      if (!executionCtx) throw new Error("This context has no ExecutionContext");
      return executionCtx;
    },
    get(key) {
      if (key === "user") return user;
      return undefined;
    },
  };
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const [{ default: students }, { default: assignments }, { default: review }] = await Promise.all([
      import("../src/routes/teacher/students.ts"),
      import("../src/routes/teacher/assignments.ts"),
      import("../src/routes/teacher/review.ts"),
    ]);
    const app = new Hono();
    app.route("/api/v1/teacher", students);
    app.route("/api/v1/teacher", assignments);
    app.route("/api/v1/teacher", review);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path, executionCtx) {
  const app = await compose();
  const response = await app.request(
    path,
    { method: "GET", headers: { authorization: "Bearer test-token" } },
    {},
    executionCtx,
  );
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: response.status, body, text };
}

function auditInserts(state) {
  return state.inserts.filter((entry) => entry.table === "teacher_access_audit");
}

// ── lib/teacher-audit.ts ────────────────────────────────────────────────────

test("auditTeacherAccess: пишет строку и отдаёт запись в waitUntil", async () => {
  const state = setup();
  const { auditTeacherAccess } = await loadAuditLib();
  const scheduled = [];
  const c = fakeContext({
    user: { id: TEACHER_ID },
    path: "/api/v1/teacher/students",
    executionCtx: { waitUntil(promise) { scheduled.push(promise); } },
  });
  auditTeacherAccess(c, "teacher.students.list");
  const rows = auditInserts(state);
  assert.equal(rows.length, 1, "одна строка аудита");
  assert.deepEqual(rows[0].row, {
    actor_id: TEACHER_ID,
    action: "teacher.students.list",
    student_id: null,
    route: "/api/v1/teacher/students",
    meta: {},
  });
  assert.equal(scheduled.length, 1, "запись запланирована через waitUntil");
  await scheduled[0];
});

test("auditTeacherAccess: student_id и meta передаются как есть", async () => {
  const state = setup();
  const { auditTeacherAccess } = await loadAuditLib();
  auditTeacherAccess(fakeContext({ user: { id: TEACHER_ID } }), "teacher.students.detail", STUDENT_ID, { detail_level: 1 });
  const rows = auditInserts(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].row.student_id, STUDENT_ID);
  assert.deepEqual(rows[0].row.meta, { detail_level: 1 });
  await sleep();
});

test("auditTeacherAccess: без actor не пишет", async () => {
  const state = setup();
  const { auditTeacherAccess } = await loadAuditLib();
  const scheduled = [];
  auditTeacherAccess(
    fakeContext({ user: undefined, executionCtx: { waitUntil(promise) { scheduled.push(promise); } } }),
    "teacher.students.list",
  );
  assert.equal(auditInserts(state).length, 0);
  assert.equal(scheduled.length, 0);
  assert.equal(state.queries.some((q) => q.table === "teacher_access_audit"), false);
});

test("auditTeacherAccess: без service-клиента — только warn, без исключения", async () => {
  setup({ serviceNull: true });
  const { auditTeacherAccess } = await loadAuditLib();
  const capture = captureWarnings();
  try {
    assert.doesNotThrow(() => auditTeacherAccess(fakeContext({ user: { id: TEACHER_ID } }), "teacher.students.list"));
  } finally {
    capture.restore();
  }
  assert.ok(capture.warnings.some((line) => line.includes("[teacher-audit] service unavailable")), capture.warnings.join("\n"));
});

test("auditTeacherAccess: ошибка insert (error/reject/throw) не бросает — только warn", async () => {
  const { auditTeacherAccess } = await loadAuditLib();
  for (const mode of ["error", "reject", "throw"]) {
    setup({ insertMode: mode });
    const capture = captureWarnings();
    try {
      assert.doesNotThrow(() => auditTeacherAccess(fakeContext({ user: { id: TEACHER_ID } }), "teacher.students.list"), `mode=${mode}`);
      await sleep();
    } finally {
      capture.restore();
    }
    assert.ok(capture.warnings.some((line) => line.includes("[teacher-audit]")), `mode=${mode}: ожидалось предупреждение`);
  }
});

test("auditTeacherAccess: без ExecutionContext не бросает и всё равно пишет", async () => {
  const state = setup();
  const { auditTeacherAccess } = await loadAuditLib();
  const capture = captureWarnings();
  try {
    assert.doesNotThrow(() => auditTeacherAccess(fakeContext({ user: { id: TEACHER_ID } }), "teacher.students.list"));
    await sleep();
  } finally {
    capture.restore();
  }
  assert.equal(auditInserts(state).length, 1, "запись сделана fire-and-forget");
  assert.deepEqual(capture.warnings, [], "лишних предупреждений нет");
});

// ── маршруты teacher/* ──────────────────────────────────────────────────────

test("GET /teacher/students → аудит teacher.students.list (и waitUntil на маршруте)", async () => {
  const state = setup();
  const scheduled = [];
  const result = await request("/api/v1/teacher/students", { waitUntil(promise) { scheduled.push(promise); } });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  assert.equal(result.body.data.items.length, 1, "ростер отдан");
  const rows = auditInserts(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].row.actor_id, TEACHER_ID);
  assert.equal(rows[0].row.action, "teacher.students.list");
  assert.equal(rows[0].row.student_id, null);
  assert.equal(rows[0].row.route, "/api/v1/teacher/students");
  assert.equal(scheduled.length, 1, "insert ушёл в waitUntil");
  await scheduled[0];
  assert.equal(auditInserts(state)[0].row.action, "teacher.students.list");
});

test("GET /teacher/students/:id/attempts → аудит teacher.students.detail со student_id", async () => {
  const state = setup();
  const result = await request(`/api/v1/teacher/students/${STUDENT_ID}/attempts`);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  const rows = auditInserts(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].row.action, "teacher.students.detail");
  assert.equal(rows[0].row.student_id, STUDENT_ID);
  assert.equal(rows[0].row.actor_id, TEACHER_ID);
  assert.equal(rows[0].row.route, `/api/v1/teacher/students/${STUDENT_ID}/attempts`);
  await sleep();
});

test("GET /teacher/students/:id/test/:testId/answers → аудит teacher.students.breakdown со student_id", async () => {
  const state = setup();
  const result = await request(`/api/v1/teacher/students/${STUDENT_ID}/test/${TEST_ID}/answers`);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  const rows = auditInserts(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].row.action, "teacher.students.breakdown");
  assert.equal(rows[0].row.student_id, STUDENT_ID);
  assert.equal(rows[0].row.route, `/api/v1/teacher/students/${STUDENT_ID}/test/${TEST_ID}/answers`);
  await sleep();
});

test("GET /teacher/assignments → аудит teacher.assignments.list", async () => {
  const state = setup();
  const result = await request("/api/v1/teacher/assignments");
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  const rows = auditInserts(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].row.action, "teacher.assignments.list");
  assert.equal(rows[0].row.actor_id, TEACHER_ID);
  assert.equal(rows[0].row.route, "/api/v1/teacher/assignments");
  await sleep();
});

test("GET /teacher/review/open-answers → аудит teacher.review.open_answers", async () => {
  const state = setup();
  const result = await request("/api/v1/teacher/review/open-answers");
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  const rows = auditInserts(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].row.action, "teacher.review.open_answers");
  assert.equal(rows[0].row.actor_id, TEACHER_ID);
  assert.equal(rows[0].row.route, "/api/v1/teacher/review/open-answers");
  await sleep();
});

test("ошибка записи аудита не ломает ответ преподавателю (200)", async () => {
  const state = setup({ insertMode: "reject" });
  const capture = captureWarnings();
  let result;
  try {
    result = await request("/api/v1/teacher/students");
    await sleep();
  } finally {
    capture.restore();
  }
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  assert.equal(result.body.data.items.length, 1, "данные ростера на месте");
  assert.ok(auditInserts(state).length >= 1, "попытка записи была");
  assert.ok(capture.warnings.some((line) => line.includes("[teacher-audit]")), "сбой записи залогирован");
});

test("отказ в доступе (403) строку аудита не пишет", async () => {
  const tables = baseTables();
  tables.teacher_assignments = [];
  tables.group_memberships = [];
  const state = setup({ tables });
  const result = await request(`/api/v1/teacher/students/${OTHER_STUDENT_ID}/attempts`);
  assert.equal(result.status, 403, JSON.stringify(result.body));
  assert.equal(result.body.error.code, "FORBIDDEN");
  await sleep();
  assert.equal(auditInserts(state).length, 0, "доступ не предоставлен — аудита нет");
});

test("student вне области в разборе → 403 и строки аудита нет", async () => {
  const tables = baseTables();
  tables.teacher_assignments = [];
  tables.group_memberships = [];
  const state = setup({ tables });
  const result = await request(`/api/v1/teacher/students/${OTHER_STUDENT_ID}/test/${TEST_ID}/answers`);
  assert.equal(result.status, 403, JSON.stringify(result.body));
  await sleep();
  assert.equal(auditInserts(state).length, 0);
});
