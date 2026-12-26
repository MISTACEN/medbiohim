/**
 * pack-338 (ASSIGN-QCOUNT-NULL): GET /tests/assignments отдаёт живой счёт
 * вопросов, когда колонка test_assignments.question_count пуста или расходится
 * с живым банком теста.
 *
 * Замер по прод-БД 25.12.2026: единственное назначение имело
 * question_count = null при 27 живых связях test_questions → студент видел
 * пустое число вопросов назначения. Колонку код не пересчитывает, поэтому
 * маршрут должен сам читать живой банк: test_questions + questions!inner(...)
 * с фильтрами is_published = true и archived_at is null (образец —
 * routes/teacher/tests.ts, счётчик вопросов своих тестов преподавателя).
 *
 * Настоящий Hono, настоящий routes/tests/02-history.ts, настоящие
 * middleware/auth и routes/tests/shared.ts; подменён только lib/supabase.ts.
 *
 * Run: node --test test/tests-assignments-question-count.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const STUDENT = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.test" };
const STUDENT_TOKEN = "student-token";
const TEACHER = { id: "33333333-3333-4333-8333-333333333333", full_name: "Преподаватель" };
const GROUP_ID = "44444444-4444-4444-8444-444444444444";
const SUBJECT_ID = "55555555-5555-4555-8555-555555555555";
const TEST_NULL_COLUMN = "66666666-6666-4666-8666-666666666666";
const TEST_STALE_COLUMN = "77777777-7777-4777-8777-777777777777";
const ASSIGN_NULL_COLUMN = "88888888-8888-4888-8888-888888888888";
const ASSIGN_STALE_COLUMN = "99999999-9999-4999-8999-999999999999";

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_ASSIGN_QCOUNT__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const user = state.tokens[token];
  if (!user) return null;
  return { user, accessToken: token };
}
export function createUserClient(_env, accessToken) {
  return globalThis.__MBH_ASSIGN_QCOUNT__.userDbFor(accessToken);
}
export function createServiceClient() {
  return globalThis.__MBH_ASSIGN_QCOUNT__.serviceDb;
}
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() { return null; }
export function isConfigured() { return true; }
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
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/**
 * Мини-клиент Supabase для GET /tests/assignments.
 *
 * Поддерживает то, что использует маршрут: eq/is/in, диапазон range(from,to),
 * встроенные связи с семантикой `!inner` (test_questions → questions по
 * question_id, test_assignments → tests по test_id, tests → subjects):
 * связь без строки отбрасывает строку, фильтр по `relation.column` сравнивается
 * с полем встроенной строки. `state.failCounts` роняет только чтение
 * test_questions — проверяем, что список назначений при этом не падает.
 */
function makeDb({ tables, state }) {
  const questionsById = new Map(tables.questions.map((q) => [String(q.id), q]));
  const testsById = new Map(tables.tests.map((t) => [String(t.id), t]));
  const subjectsById = new Map(tables.subjects.map((s) => [String(s.id), s]));

  function embed(table, row) {
    if (table === "test_questions") {
      return { ...row, questions: questionsById.get(String(row.question_id)) || null };
    }
    if (table === "test_assignments") {
      const found = testsById.get(String(row.test_id));
      const test = found ? { ...found, subjects: subjectsById.get(String(found.subject_id)) || null } : null;
      return { ...row, tests: test };
    }
    return row;
  }

  function from(table) {
    const query = { table, filters: [], from: 0, to: null };
    const rows = () => (tables[table] || []).map((row) => embed(table, row));

    const valueOf = (row, column) => {
      if (!column.includes(".")) return { present: true, value: row?.[column] };
      const [relation, field] = column.split(".");
      let target = row?.[relation];
      if (Array.isArray(target)) target = target[0];
      if (target == null) return { present: false, value: undefined };
      return { present: true, value: target[field] };
    };

    const matches = (row) => query.filters.every(({ op, column, value }) => {
      const { present, value: actual } = valueOf(row, column);
      // !inner: строка без связанной записи не проходит дальше.
      if (!present) return false;
      if (op === "eq") return String(actual) === String(value);
      if (op === "is") return value === null ? actual == null : String(actual) === String(value);
      if (op === "in") return (value || []).map(String).includes(String(actual));
      return true;
    });

    function execute() {
      state.queries.push({
        table,
        filters: query.filters.map(({ op, column, value }) => `${column} ${op} ${JSON.stringify(value)}`),
        range: [query.from, query.to],
      });
      if (table === "test_questions" && state.failCounts) {
        return { data: null, error: { message: "test_questions недоступна", code: "XX000" } };
      }
      const out = rows().filter(matches);
      const sliced = query.to == null ? out : out.slice(query.from, query.to + 1);
      return { data: sliced, error: null };
    }

    const api = {
      select() { return api; },
      eq(column, value) { query.filters.push({ op: "eq", column, value }); return api; },
      is(column, value) { query.filters.push({ op: "is", column, value }); return api; },
      in(column, value) { query.filters.push({ op: "in", column, value }); return api; },
      order() { return api; },
      limit() { return api; },
      range(lo, hi) { query.from = lo; query.to = hi; return api; },
      then(onFulfilled, onRejected) {
        return Promise.resolve(execute()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return { from };
}

const LIVE = (id) => ({ id, is_published: true, archived_at: null });
const DRAFT = (id) => ({ id, is_published: false, archived_at: null });
const ARCHIVED = (id) => ({ id, is_published: true, archived_at: "2026-11-21T00:00:00.000Z" });

function setup() {
  const tables = {
    subjects: [{ id: SUBJECT_ID, name: "Биохимия" }],
    tests: [
      // колонка назначения пуста, у теста 3 живых + 2 черновых + 1 архивный вопрос
      { id: TEST_NULL_COLUMN, title: "Тест с пустой колонкой", is_published: true, archived_at: null, subject_id: SUBJECT_ID, created_by: TEACHER.id },
      // колонка назначения устарела (10), живых вопросов 4 (+ черновой и архивный)
      { id: TEST_STALE_COLUMN, title: "Тест с устаревшей колонкой", is_published: true, archived_at: null, subject_id: SUBJECT_ID, created_by: TEACHER.id },
    ],
    questions: [
      { ...LIVE("q1"), text: "живой 1" },
      { ...LIVE("q2"), text: "живой 2" },
      { ...LIVE("q3"), text: "живой 3" },
      { ...LIVE("q4"), text: "живой 4" },
      { ...LIVE("q5"), text: "живой 5" },
      { ...LIVE("q6"), text: "живой 6" },
      { ...LIVE("q7"), text: "живой 7" },
      { ...DRAFT("q8"), text: "черновик 1" },
      { ...DRAFT("q9"), text: "черновик 2" },
      { ...DRAFT("q10"), text: "черновик 3" },
      { ...ARCHIVED("q11"), text: "архивный 1" },
      { ...ARCHIVED("q12"), text: "архивный 2" },
    ],
    test_questions: [
      // TEST_NULL_COLUMN: 3 живых, 2 черновых, 1 архивный
      { test_id: TEST_NULL_COLUMN, question_id: "q1" },
      { test_id: TEST_NULL_COLUMN, question_id: "q2" },
      { test_id: TEST_NULL_COLUMN, question_id: "q3" },
      { test_id: TEST_NULL_COLUMN, question_id: "q8" },
      { test_id: TEST_NULL_COLUMN, question_id: "q9" },
      { test_id: TEST_NULL_COLUMN, question_id: "q11" },
      // TEST_STALE_COLUMN: 4 живых, 1 черновой, 1 архивный
      { test_id: TEST_STALE_COLUMN, question_id: "q4" },
      { test_id: TEST_STALE_COLUMN, question_id: "q5" },
      { test_id: TEST_STALE_COLUMN, question_id: "q6" },
      { test_id: TEST_STALE_COLUMN, question_id: "q7" },
      { test_id: TEST_STALE_COLUMN, question_id: "q10" },
      { test_id: TEST_STALE_COLUMN, question_id: "q12" },
    ],
    test_assignments: [
      {
        id: ASSIGN_NULL_COLUMN, test_id: TEST_NULL_COLUMN, group_id: GROUP_ID,
        due_at: null, time_limit_sec: null, max_attempts: 1, question_count: null,
        instructions: null, created_at: "2026-12-20T10:00:00.000Z",
      },
      {
        id: ASSIGN_STALE_COLUMN, test_id: TEST_STALE_COLUMN, group_id: GROUP_ID,
        due_at: null, time_limit_sec: null, max_attempts: 1, question_count: 10,
        instructions: null, created_at: "2026-12-19T10:00:00.000Z",
      },
    ],
    test_assignment_students: [],
    group_memberships: [{ group_id: GROUP_ID, user_id: STUDENT.id, is_active: true }],
    users: [{ id: TEACHER.id, full_name: TEACHER.full_name, display_name: "Преподаватель" }],
  };
  const state = {
    tokens: { [STUDENT_TOKEN]: STUDENT },
    queries: [],
    failCounts: false,
  };
  state.userDbFor = () => makeDb({ tables, state });
  state.serviceDb = makeDb({ tables, state });
  globalThis.__MBH_ASSIGN_QCOUNT__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { registerHistoryRoutes } = await import("../src/routes/tests/02-history.ts");
    const app = new Hono();
    registerHistoryRoutes(app);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path, { token } = {}) {
  const app = await compose();
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await app.request(path, { method: "GET", headers }, {});
  const text = await response.text();
  let parsed = null;
  if (text) {
    try { parsed = JSON.parse(text); } catch { parsed = text; }
  }
  return { status: response.status, body: parsed };
}

const byId = (items, id) => items.find((item) => String(item.id) === String(id));

test("(а) назначение с question_count: null отдаёт живой счёт вопросов (3 живых из 6 связей)", async () => {
  setup();
  const result = await request("/assignments", { token: STUDENT_TOKEN });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  const items = result.body.data.items;
  assert.equal(items.length, 2, "оба назначения студента на месте");
  const nullColumn = byId(items, ASSIGN_NULL_COLUMN);
  assert.ok(nullColumn, "назначение с пустой колонкой в ответе");
  // 3 живых + 2 черновых + 1 архивный: считаем только живые (is_published и не архив).
  assert.equal(nullColumn.question_count, 3, "question_count = живой счёт, а не null из колонки");
});

test("(б) назначение с устаревшей колонкой question_count: 10 отдаёт живой счёт 4", async () => {
  setup();
  const result = await request("/assignments", { token: STUDENT_TOKEN });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const items = result.body.data.items;
  const stale = byId(items, ASSIGN_STALE_COLUMN);
  assert.ok(stale, "назначение с устаревшей колонкой в ответе");
  // 4 живых + 1 черновой + 1 архивный: живой счёт авторитетнее колонки.
  assert.equal(stale.question_count, 4, "живой счёт авторитетнее колонки 10");
});

test("(в) ошибка счётчика вопросов не роняет список — возвращается значение колонки", async () => {
  const state = setup();
  state.failCounts = true;
  const result = await request("/assignments", { token: STUDENT_TOKEN });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true, "список назначений отдан, а не 503");
  const items = result.body.data.items;
  assert.equal(items.length, 2, "оба назначения в ответе");
  assert.equal(byId(items, ASSIGN_NULL_COLUMN).question_count, null, "упавший счётчик → колонка (null)");
  assert.equal(byId(items, ASSIGN_STALE_COLUMN).question_count, 10, "упавший счётчик → колонка (10)");
  const countQueries = state.queries.filter((q) => q.table === "test_questions");
  assert.ok(countQueries.length >= 1, "запрос живого счёта действительно был");
});
