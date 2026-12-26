/**
 * pack-348 (DRAFT-TEACHER-GUARDS): преподавательские чтения `questions`
 * не отдают текст и эталон чернового вопроса (`is_published = false`).
 *
 * Два чтения `questions` по id (аудит DRAFT-READS-AUDIT §2):
 *  - GET /teacher/review/open-answers (routes/teacher/review.ts): очередь
 *    ручной проверки; `shapeAnswer` отдавал `question_text` и `etalon`
 *    чернового вопроса;
 *  - GET /teacher/students/:id/test/:testId/answers (routes/teacher/students.ts):
 *    разбор попытки отдавал текст и (при detail_level >= 3) эталон черновика.
 *
 * Конвенция pack-321: скрытый вопрос — текст «—», эталона нет, строка
 * остаётся; добавлены признаки `archived` и `draft`.
 *
 * Настоящие Hono, routes/teacher/review.ts, routes/teacher/students.ts;
 * подменены middleware/auth и lib/supabase (фейковая PostgREST-база).
 *
 * Run: node --test test/draft-teacher-guards.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_TEACHER_DRAFT__;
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
export function createServiceClient() { return globalThis.__MBH_TEACHER_DRAFT__.db; }
export function createUserClient() { return globalThis.__MBH_TEACHER_DRAFT__.db; }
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
const DRAFT_ID = "55555555-5555-4555-8555-555555555555";
const ARCHIVED_ID = "66666666-6666-4666-8666-666666666666";
const GROUP_ID = "88888888-8888-4888-8888-888888888888";
const OTHER_TEACHER_ID = "99999999-9999-4999-8999-999999999999";

const LIVE_TEXT = "Живой вопрос про почки";
const LIVE_ANSWER = "Живой эталон: почка фильтрует плазму";
const DRAFT_TEXT = "Черновой вопрос про селезёнку";
const DRAFT_ANSWER = "Черновой эталон: селезёнка фильтрует кровь";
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

function question(id, questionText, answer, archivedAt, isPublished) {
  return { id, text: questionText, answer, archived_at: archivedAt, is_published: isPublished };
}

function answerRow(index, questionId, answerText, moment) {
  return {
    id: `77777777-7777-4777-8777-77777777770${index}`,
    user_id: STUDENT_ID,
    test_id: TEST_ID,
    question_id: questionId,
    answer_text: answerText,
    is_correct: null,
    score: null,
    grading_status: "pending",
    grading_source: null,
    grading_feedback: null,
    answered_at: moment,
    tests: { title: "Тест по физиологии" },
  };
}

function baseTables() {
  return {
    user_roles: [{ user_id: TEACHER_ID, roles: { code: "teacher" } }],
    tests: [{ id: TEST_ID, created_by: TEACHER_ID, title: "Тест по физиологии", archived_at: null }],
    teacher_assignments: [{ teacher_id: TEACHER_ID, group_id: null, student_id: STUDENT_ID }],
    group_memberships: [],
    test_answers: [],
    questions: [
      question(LIVE_ID, LIVE_TEXT, LIVE_ANSWER, null, true),
      question(DRAFT_ID, DRAFT_TEXT, DRAFT_ANSWER, null, false),
      question(ARCHIVED_ID, ARCHIVED_TEXT, ARCHIVED_ANSWER, "2026-11-01T00:00:00.000Z", true),
    ],
    users: [{ id: STUDENT_ID, full_name: "Иван Студент", display_name: null, email: "student@example.test" }],
  };
}

function setup(overrides = {}) {
  const tables = baseTables();
  tables.test_preparation_results = [
    answerRow(1, LIVE_ID, "мой ответ на живой вопрос", "2026-12-05T10:01:00.000Z"),
    answerRow(2, DRAFT_ID, "мой ответ на черновой вопрос", "2026-12-05T10:02:00.000Z"),
    answerRow(3, ARCHIVED_ID, "мой ответ на архивный вопрос", "2026-12-05T10:03:00.000Z"),
  ];
  Object.assign(tables, overrides);
  const state = makeDb(tables);
  state.user = { id: TEACHER_ID, email: "teacher@example.test" };
  globalThis.__MBH_TEACHER_DRAFT__ = state;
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

test("GET /teacher/students/:id/test/:testId/answers: черновой вопрос без текста и эталона, живой — с текстом, архивный скрыт", async () => {
  const state = setup();
  const result = await request(`/api/v1/teacher/students/${STUDENT_ID}/test/${TEST_ID}/answers`);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  assert.equal(result.body.data.detail_level, 1, "пустой detail_level → fail-closed 1");

  const items = result.body.data.items;
  assert.equal(items.length, 3, "все три строки разбора на месте");
  const live = items.find((item) => item.question_id === LIVE_ID);
  const draft = items.find((item) => item.question_id === DRAFT_ID);
  const archived = items.find((item) => item.question_id === ARCHIVED_ID);
  assert.ok(live && draft && archived, "живой, черновой и архивный вопросы в разборе");

  assert.equal(live.text, LIVE_TEXT, "у живого вопроса текст на месте");
  assert.equal(live.etalon, undefined, "при detail_level 1 эталон не отдаётся");
  assert.equal(live.student_answer, null, "при detail_level 1 ответ студента не отдаётся");
  assert.equal(live.archived, false);
  assert.equal(Boolean(live.draft), false);

  assert.equal(draft.text, "—", "текст чернового вопроса не отдаётся");
  assert.equal(draft.etalon, undefined, "эталон чернового вопроса не отдаётся");
  assert.equal(draft.archived, false, "черновик не помечается архивным");
  assert.equal(draft.draft, true, "строка помечена как черновая");
  assert.equal(draft.student_answer, null, "при detail_level 1 ответ студента не отдаётся");

  assert.equal(archived.text, "—", "текст архивного вопроса по-прежнему не отдаётся");
  assert.equal(archived.etalon, undefined, "эталон архивного вопроса по-прежнему не отдаётся");
  assert.equal(archived.archived, true, "строка по-прежнему помечена как архивная");

  assert.equal(result.text.includes(DRAFT_TEXT), false, "текст чернового вопроса не ушёл в ответ");
  assert.equal(result.text.includes(DRAFT_ANSWER), false, "эталон чернового вопроса не ушёл в ответ");
  assert.equal(result.text.includes(ARCHIVED_TEXT), false, "текст архивного вопроса не ушёл в ответ");
  assert.equal(result.text.includes(ARCHIVED_ANSWER), false, "эталон архивного вопроса не ушёл в ответ");

  const read = questionsSelect(state);
  assert.ok(read.columns.includes("is_published"), `is_published читается: ${read.columns}`);
  assert.ok(read.columns.includes("archived_at"), `archived_at читается: ${read.columns}`);
});

test("GET /teacher/review/open-answers: черновой вопрос без текста и эталона, живой — как раньше, архивный скрыт", async () => {
  const state = setup();
  const result = await request("/api/v1/teacher/review/open-answers");
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);

  const items = result.body.data.items;
  assert.equal(items.length, 3, "все три строки очереди на месте");
  const live = items.find((item) => item.question_id === LIVE_ID);
  const draft = items.find((item) => item.question_id === DRAFT_ID);
  const archived = items.find((item) => item.question_id === ARCHIVED_ID);
  assert.ok(live && draft && archived, "живой, черновой и архивный вопросы в очереди");

  assert.equal(live.question_text, LIVE_TEXT, "у живого вопроса текст на месте");
  assert.equal(live.etalon, LIVE_ANSWER, "у живого вопроса эталон на месте");
  assert.equal(live.archived, false);
  assert.equal(Boolean(live.draft), false);

  assert.equal(draft.question_text, "—", "текст чернового вопроса не отдаётся");
  assert.equal(draft.etalon, null, "эталон чернового вопроса не отдаётся");
  assert.equal(draft.archived, false, "черновик не помечается архивным");
  assert.equal(draft.draft, true, "строка помечена как черновая");
  assert.equal(draft.student_answer, "мой ответ на черновой вопрос", "ответ студента остаётся для проверки");

  assert.equal(archived.question_text, "—", "текст архивного вопроса по-прежнему не отдаётся");
  assert.equal(archived.etalon, null, "эталон архивного вопроса по-прежнему не отдаётся");
  assert.equal(archived.archived, true, "строка по-прежнему помечена как архивная");

  assert.equal(result.text.includes(DRAFT_TEXT), false, "текст чернового вопроса не ушёл в ответ");
  assert.equal(result.text.includes(DRAFT_ANSWER), false, "эталон чернового вопроса не ушёл в ответ");
  assert.equal(result.text.includes(ARCHIVED_TEXT), false, "текст архивного вопроса не ушёл в ответ");
  assert.equal(result.text.includes(ARCHIVED_ANSWER), false, "эталон архивного вопроса не ушёл в ответ");

  const read = questionsSelect(state);
  assert.ok(read.columns.includes("is_published"), `is_published читается: ${read.columns}`);
  assert.ok(read.columns.includes("archived_at"), `archived_at читается: ${read.columns}`);
});

test("GET /teacher/students/:id/test/:testId/answers: пустой или невалидный detail_level → 1 (fail-closed)", async () => {
  for (const detail_level of [null, "", "abc", 0]) {
    const state = setup({
      group_memberships: [{ group_id: GROUP_ID, user_id: STUDENT_ID, is_active: true }],
      teacher_assignments: [{ teacher_id: TEACHER_ID, group_id: GROUP_ID, student_id: null, detail_level }],
    });
    const result = await request(`/api/v1/teacher/students/${STUDENT_ID}/test/${TEST_ID}/answers`);
    assert.equal(result.status, 200, `${JSON.stringify(detail_level)}: ${JSON.stringify(result.body)}`);
    assert.equal(result.body.data.detail_level, 1, `detail_level=${JSON.stringify(detail_level)} → 1`);
    const live = result.body.data.items.find((item) => item.question_id === LIVE_ID);
    assert.ok(live, "живой вопрос в разборе");
    assert.equal(live.text, LIVE_TEXT);
    assert.equal(live.etalon, undefined, "эталон не отдаётся при уровне 1");
    assert.equal(live.student_answer, null, "ответ студента не отдаётся при уровне 1");
    const read = state.queries.find((query) => query.table === "teacher_assignments" && String(query.columns).includes("detail_level"));
    assert.ok(read, "teacher_assignments читается с detail_level");
  }
});

test("GET /teacher/students/:id/test/:testId/answers: персональное назначение student_id учитывается (detail_level 4)", async () => {
  const state = setup({
    group_memberships: [],
    teacher_assignments: [{ teacher_id: TEACHER_ID, group_id: null, student_id: STUDENT_ID, detail_level: 4 }],
  });
  const result = await request(`/api/v1/teacher/students/${STUDENT_ID}/test/${TEST_ID}/answers`);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.data.detail_level, 4, "персональное назначение student_id даёт уровень 4");
  const items = result.body.data.items;
  const live = items.find((item) => item.question_id === LIVE_ID);
  const draft = items.find((item) => item.question_id === DRAFT_ID);
  const archived = items.find((item) => item.question_id === ARCHIVED_ID);
  assert.ok(live && draft && archived);
  assert.equal(live.etalon, LIVE_ANSWER, "при уровне 4 эталон живого вопроса отдаётся");
  assert.equal(live.student_answer, "мой ответ на живой вопрос");
  assert.equal(draft.text, "—", "текст чернового вопроса не отдаётся");
  assert.equal(draft.etalon, null, "эталон чернового вопроса не отдаётся даже при detail_level >= 3");
  assert.equal(draft.student_answer, "мой ответ на черновой вопрос", "ответ студента остаётся в разборе");
  assert.equal(archived.text, "—");
  assert.equal(archived.etalon, null);
  assert.equal(result.text.includes(DRAFT_TEXT), false);
  assert.equal(result.text.includes(DRAFT_ANSWER), false);
  const reads = state.queries.filter((query) => query.table === "teacher_assignments");
  assert.ok(
    reads.some((query) => query.filters.some((filter) => filter.startsWith("student_id eq "))),
    "персональное назначение читается по student_id",
  );
});

test("GET /teacher/students/:id/test/:testId/answers: явный уровень группы 2 работает, чужое персональное назначение не учитывается", async () => {
  setup({
    group_memberships: [{ group_id: GROUP_ID, user_id: STUDENT_ID, is_active: true }],
    teacher_assignments: [
      { teacher_id: TEACHER_ID, group_id: GROUP_ID, student_id: null, detail_level: 2 },
      { teacher_id: OTHER_TEACHER_ID, group_id: null, student_id: STUDENT_ID, detail_level: 4 },
    ],
  });
  const result = await request(`/api/v1/teacher/students/${STUDENT_ID}/test/${TEST_ID}/answers`);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.data.detail_level, 2, "чужое назначение не поднимает уровень, уровень группы 2 сохранён");
  const live = result.body.data.items.find((item) => item.question_id === LIVE_ID);
  assert.equal(live.student_answer, "мой ответ на живой вопрос", "уровень 2 отдаёт ответ студента");
  assert.equal(live.etalon, undefined, "уровень 2 не отдаёт эталон");
});

test("GET /teacher/students/:id/attempts: пустой detail_level → 1 (fail-closed)", async () => {
  setup();
  const result = await request(`/api/v1/teacher/students/${STUDENT_ID}/attempts`);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.data.detail_level, 1, "карточка студента тоже fail-closed 1");
});
