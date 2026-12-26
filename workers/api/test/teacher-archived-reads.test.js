/**
 * pack-326 (TEACHER-ARCHIVED-SOURCES): преподавательские чтения `questions`
 * не отдают текст и эталон архивного вопроса.
 *
 * Два чтения `questions` без учёта `archived_at` (аудит ARCHIVED-READS-AUDIT-2
 * §5.2, §5.3):
 *  - GET /teacher/review/open-answers (routes/teacher/review.ts): очередь
 *    ручной проверки брала `id,text,answer` по id из ответов студентов —
 *    преподаватель видел текст и эталон архивного вопроса;
 *  - GET /teacher/students/:id/test/:testId/answers (routes/teacher/students.ts):
 *    разбор попытки; при detail_level >= 3 эталон архивного вопроса уходил
 *    как `etalon`.
 *
 * Конвенция pack-321 (`ai/chat.ts`, `lib/mastery-source.ts`): архивность
 * читается в select (`archived_at`), у архивного вопроса текст недоступен
 * (в этих файлах — «—», как у отсутствующего вопроса), эталона нет;
 * строка журнала/разбора остаётся и помечена `archived: true`.
 *
 * Настоящие Hono, routes/teacher/review.ts, routes/teacher/students.ts;
 * подменены middleware/auth и lib/supabase (фейковая PostgREST-база).
 *
 * Run: node --test test/teacher-archived-reads.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_TEACHER_ARCHIVED__;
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
export function createServiceClient() { return globalThis.__MBH_TEACHER_ARCHIVED__.db; }
export function createUserClient() { return globalThis.__MBH_TEACHER_ARCHIVED__.db; }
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
const TEST_ID = "33333333-3333-4333-8333-333333333333";
const LIVE_ID = "44444444-4444-4444-8444-444444444444";
const ARCHIVED_ID = "55555555-5555-4555-8555-555555555555";
const ARCHIVED_AT = "2026-11-01T00:00:00.000Z";

const LIVE_TEXT = "Живой вопрос про почки";
const LIVE_ANSWER = "Живой эталон: почка фильтрует плазму";
const ARCHIVED_TEXT = "Архивный вопрос про печень";
const ARCHIVED_ANSWER = "Архивный эталон: печень обезвреживает аммиак";

/** Значение колонки, в том числе вложенной (`test_attempts.test_id`). */
function pick(row, column) {
  return column.split(".").reduce((acc, key) => (acc == null ? acc : acc[key]), row);
}

/**
 * Фейковая PostgREST-база: eq/in/is(null), limit, order и maybeSingle.
 * Колонки select запоминаются для проверки состава чтения.
 */
function makeDb(tables) {
  const state = { queries: [], tables, user: null, db: null };

  function from(table) {
    const query = { table, columns: "", filters: [], limit: null };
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
        columns: query.columns,
        filters: query.filters.map(({ op, column, value }) => `${column} ${op} ${JSON.stringify(value)}`),
      });
      let out = rows.filter(matches);
      if (typeof query.limit === "number") out = out.slice(0, query.limit);
      return { data: out, error: null };
    }
    const api = {
      select(columns) { query.columns = String(columns || "*"); return api; },
      eq(column, value) { query.filters.push({ op: "eq", column, value }); return api; },
      in(column, value) { query.filters.push({ op: "in", column, value }); return api; },
      is(column, value) { query.filters.push({ op: "is", column, value }); return api; },
      not() { return api; },
      order() { return api; },
      limit(value) { query.limit = value; return api; },
      maybeSingle() {
        const result = run();
        return Promise.resolve({ data: result.data[0] ?? null, error: result.error });
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve(run()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }

  state.db = { from };
  return state;
}

function baseTables() {
  return {
    user_roles: [{ user_id: TEACHER_ID, roles: { code: "teacher" } }],
    tests: [{ id: TEST_ID, created_by: TEACHER_ID, title: "Тест по физиологии", archived_at: null }],
    teacher_assignments: [{ teacher_id: TEACHER_ID, group_id: null, student_id: STUDENT_ID, detail_level: 4 }],
    group_memberships: [],
    test_answers: [],
    questions: [
      { id: LIVE_ID, text: LIVE_TEXT, answer: LIVE_ANSWER, archived_at: null },
      { id: ARCHIVED_ID, text: ARCHIVED_TEXT, answer: ARCHIVED_ANSWER, archived_at: ARCHIVED_AT },
    ],
    users: [{ id: STUDENT_ID, full_name: "Иван Студент", display_name: null, email: "student@example.test" }],
  };
}

function setup() {
  const tables = baseTables();
  tables.test_preparation_results = [
    {
      id: "66666666-6666-4666-8666-666666666666",
      user_id: STUDENT_ID,
      test_id: TEST_ID,
      question_id: LIVE_ID,
      answer_text: "мой ответ на живой вопрос",
      is_correct: null,
      score: null,
      grading_status: "pending",
      grading_source: null,
      grading_feedback: null,
      answered_at: "2026-12-05T10:01:00.000Z",
      tests: { title: "Тест по физиологии" },
    },
    {
      id: "77777777-7777-4777-8777-777777777777",
      user_id: STUDENT_ID,
      test_id: TEST_ID,
      question_id: ARCHIVED_ID,
      answer_text: "мой ответ на архивный вопрос",
      is_correct: null,
      score: null,
      grading_status: "pending",
      grading_source: null,
      grading_feedback: null,
      answered_at: "2026-12-05T10:02:00.000Z",
      tests: { title: "Тест по физиологии" },
    },
  ];
  const state = makeDb(tables);
  state.user = { id: TEACHER_ID, email: "teacher@example.test" };
  globalThis.__MBH_TEACHER_ARCHIVED__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const [{ default: review }, { default: students }] = await Promise.all([
      import("../src/routes/teacher/review.ts"),
      import("../src/routes/teacher/students.ts"),
    ]);
    const app = new Hono();
    app.route("/api/v1/teacher", review);
    app.route("/api/v1/teacher", students);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path) {
  const app = await compose();
  const response = await app.request(path, { method: "GET", headers: { authorization: "Bearer test-token" } }, {});
  const text = await response.text();
  let parsed = null;
  if (text) {
    try { parsed = JSON.parse(text); } catch { parsed = text; }
  }
  return { status: response.status, body: parsed, text };
}

function questionsSelect(state) {
  const read = state.queries.find((query) => query.table === "questions");
  assert.ok(read, "чтение questions было");
  return read;
}

test("GET /teacher/review/open-answers: архивный вопрос без текста и эталона, живой — как раньше", async () => {
  const state = setup();
  const result = await request("/api/v1/teacher/review/open-answers");
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);

  const items = result.body.data.items;
  assert.equal(items.length, 2, "обе строки очереди на месте");
  const live = items.find((item) => item.question_id === LIVE_ID);
  const archived = items.find((item) => item.question_id === ARCHIVED_ID);
  assert.ok(live && archived, "живой и архивный вопросы в очереди");

  assert.equal(live.question_text, LIVE_TEXT, "у живого вопроса текст на месте");
  assert.equal(live.etalon, LIVE_ANSWER, "у живого вопроса эталон на месте");
  assert.equal(live.archived, false);

  assert.equal(archived.question_text, "—", "текст архивного вопроса не отдаётся");
  assert.equal(archived.etalon, null, "эталон архивного вопроса не отдаётся");
  assert.equal(archived.archived, true, "строка помечена как архивная");
  assert.equal(archived.student_answer, "мой ответ на архивный вопрос", "ответ студента остаётся для проверки");

  assert.equal(result.text.includes(ARCHIVED_TEXT), false, "текст архивного вопроса не ушёл в ответ");
  assert.equal(result.text.includes(ARCHIVED_ANSWER), false, "эталон архивного вопроса не ушёл в ответ");

  const read = questionsSelect(state);
  assert.ok(read.columns.includes("archived_at"), `archived_at читается: ${read.columns}`);
});

test("GET /teacher/students/:id/test/:testId/answers: в разборе нет текста и эталона архивного вопроса", async () => {
  const state = setup();
  const result = await request(`/api/v1/teacher/students/${STUDENT_ID}/test/${TEST_ID}/answers`);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  assert.equal(result.body.data.detail_level, 4, "у преподавателя без ограничений полный уровень");

  const items = result.body.data.items;
  assert.equal(items.length, 2, "обе строки разбора на месте");
  const live = items.find((item) => item.question_id === LIVE_ID);
  const archived = items.find((item) => item.question_id === ARCHIVED_ID);
  assert.ok(live && archived, "живой и архивный вопросы в разборе");

  assert.equal(live.text, LIVE_TEXT, "у живого вопроса текст на месте");
  assert.equal(live.etalon, LIVE_ANSWER, "у живого вопроса эталон на месте при detail_level >= 3");
  assert.equal(live.archived, false);

  assert.equal(archived.text, "—", "текст архивного вопроса не отдаётся");
  assert.equal(archived.etalon, null, "эталон архивного вопроса не отдаётся даже при detail_level >= 3");
  assert.equal(archived.archived, true, "строка помечена как архивная");
  assert.equal(archived.student_answer, "мой ответ на архивный вопрос", "ответ студента остаётся в разборе");

  assert.equal(result.text.includes(ARCHIVED_TEXT), false, "текст архивного вопроса не ушёл в ответ");
  assert.equal(result.text.includes(ARCHIVED_ANSWER), false, "эталон архивного вопроса не ушёл в ответ");

  const read = questionsSelect(state);
  assert.ok(read.columns.includes("archived_at"), `archived_at читается: ${read.columns}`);
});
