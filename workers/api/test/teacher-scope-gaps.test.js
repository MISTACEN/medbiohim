/**
 * pack-363 (TEACHER-TESTS-SCOPE): аудит TEACHER-GUARD-AUDIT-2026-12-26 §3.
 *
 *  - GAP-3: POST /teacher/tests — преподаватель (не админ) создаёт тест только
 *    по предмету из своих teacher_subjects; чужой предмет → 403 FORBIDDEN,
 *    ни одной строки не создано. Админа проверка не ограничивает.
 *  - GAP-5: PATCH /teacher/tests/:id/owner — владельцем теста можно назначить
 *    только преподавателя (или админа), иначе 422 «Владельцем теста может
 *    быть только преподаватель» (как subjectTargetIsTeacher в core.ts).
 *  - GAP-4: POST /teacher/review/open-answers закрыт capability
 *    teacher.submissions.grade (по реестру lib/permissions.ts), а не
 *    teacher.content.manage.
 *
 * Настоящие Hono, routes/teacher/tests.ts и routes/teacher/review.ts;
 * подменены middleware/auth и lib/supabase (фейковая PostgREST-база).
 *
 * Run: node --test test/teacher-scope-gaps.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Hono } from "hono";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_TEACHER_SCOPE_GAPS__;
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
export function createServiceClient() { return globalThis.__MBH_TEACHER_SCOPE_GAPS__.db; }
export function createUserClient() { return globalThis.__MBH_TEACHER_SCOPE_GAPS__.db; }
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
const ADMIN_ID = "22222222-2222-4222-8222-222222222222";
const STUDENT_ID = "33333333-3333-4333-8333-333333333333";
const SUBJECT_ASSIGNED = "44444444-4444-4444-8444-444444444444";
const SUBJECT_FOREIGN = "55555555-5555-4555-8555-555555555555";
const TEST_ID = "66666666-6666-4666-8666-666666666666";
const QUESTION_ID = "77777777-7777-4777-8777-777777777777";
const QUESTION_ADMIN_ID = "77777777-7777-4777-8777-777777777778";
const ANSWER_ID = "88888888-8888-4888-8888-888888888888";

/** Значение колонки, в том числе вложенной. */
function pick(row, column) {
  return column.split(".").reduce((acc, key) => (acc == null ? acc : acc[key]), row);
}

/**
 * Фейковая PostgREST-база: select/insert/update + eq/in/is/limit/order и
 * maybeSingle. Все записи (insert/update) складываются в state.mutations,
 * чтобы проверять «создано 0 строк» и «владелец не сменился».
 */
function makeDb(tables) {
  let seq = 0;
  const makeId = () => `99999999-9999-4999-8999-${String(seq++).padStart(12, "0")}`;
  const state = { tables, queries: [], mutations: [], user: null, db: null };

  function from(table) {
    const op = { table, kind: "select", columns: "", filters: [], limit: null, order: null, payload: null };
    const rowsOf = () => (state.tables[table] ||= []);
    const matches = (row) => op.filters.every(({ op: code, column, value }) => {
      const got = pick(row, column);
      if (code === "eq") return String(got) === String(value);
      if (code === "in") return value.map(String).includes(String(got));
      if (code === "is") return value === null ? got == null : String(got) === String(value);
      return true;
    });

    function execute(single) {
      state.queries.push({
        table,
        kind: op.kind,
        columns: op.columns,
        filters: op.filters.map(({ op: code, column, value }) => `${column} ${code} ${JSON.stringify(value)}`),
      });
      if (op.kind === "insert") {
        const payload = Array.isArray(op.payload) ? op.payload : [op.payload];
        const inserted = payload.map((row) => ({ id: makeId(), ...row }));
        rowsOf().push(...inserted);
        state.mutations.push({ table, kind: "insert", rows: inserted });
        return { data: single ? inserted[0] ?? null : inserted, error: null };
      }
      if (op.kind === "update") {
        const updated = rowsOf().filter(matches);
        for (const row of updated) Object.assign(row, op.payload);
        state.mutations.push({ table, kind: "update", rows: updated, payload: op.payload });
        return { data: single ? updated[0] ?? null : updated, error: null };
      }
      let out = rowsOf().filter(matches);
      if (typeof op.limit === "number") out = out.slice(0, op.limit);
      return { data: single ? out[0] ?? null : out, error: null };
    }

    const api = {
      select(columns) { op.columns = String(columns || "*"); return api; },
      insert(payload) { op.kind = "insert"; op.payload = payload; return api; },
      update(payload) { op.kind = "update"; op.payload = payload; return api; },
      eq(column, value) { op.filters.push({ op: "eq", column, value }); return api; },
      in(column, value) { op.filters.push({ op: "in", column, value }); return api; },
      is(column, value) { op.filters.push({ op: "is", column, value }); return api; },
      not() { return api; },
      order() { return api; },
      limit(value) { op.limit = value; return api; },
      maybeSingle() { return Promise.resolve(execute(true)); },
      then(onFulfilled, onRejected) { return Promise.resolve(execute(false)).then(onFulfilled, onRejected); },
    };
    return api;
  }

  state.db = { from };
  return state;
}

function baseTables() {
  return {
    user_roles: [
      { user_id: TEACHER_ID, roles: { code: "teacher" } },
      { user_id: ADMIN_ID, roles: { code: "admin" } },
      { user_id: STUDENT_ID, roles: { code: "student" } },
    ],
    subjects: [{ id: SUBJECT_ASSIGNED }, { id: SUBJECT_FOREIGN }],
    teacher_subjects: [{ teacher_id: TEACHER_ID, subject_id: SUBJECT_ASSIGNED }],
    site_content: [{
      key: "user_questions",
      payload: {
        items: [{
          id: QUESTION_ID,
          author_id: TEACHER_ID,
          text: "Вопрос про почки",
          answer: "Эталон",
          options: ["Фильтрация", "Секреция"],
        }, {
          id: QUESTION_ADMIN_ID,
          author_id: ADMIN_ID,
          text: "Вопрос админа",
          answer: "Эталон",
          options: ["Да", "Нет"],
        }],
      },
    }],
    questions: [],
    tests: [{ id: TEST_ID, title: "Существующий тест", created_by: ADMIN_ID, archived_at: null }],
    test_questions: [],
    users: [{ id: TEACHER_ID }, { id: ADMIN_ID }, { id: STUDENT_ID }],
    test_preparation_results: [],
    test_answers: [],
  };
}

function setup(user) {
  const state = makeDb(baseTables());
  state.user = user;
  globalThis.__MBH_TEACHER_SCOPE_GAPS__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const [{ default: tests }, { default: review }] = await Promise.all([
      import("../src/routes/teacher/tests.ts"),
      import("../src/routes/teacher/review.ts"),
    ]);
    const app = new Hono();
    app.route("/api/v1/teacher", tests);
    app.route("/api/v1/teacher", review);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(method, path, body) {
  const app = await compose();
  const init = { method, headers: { authorization: "Bearer test-token" } };
  if (body !== undefined) {
    init.headers["content-type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await app.request(path, init, {});
  const text = await response.text();
  let parsed = null;
  if (text) {
    try { parsed = JSON.parse(text); } catch { parsed = text; }
  }
  return { status: response.status, body: parsed, text };
}

const createBody = (subjectId, questionId = QUESTION_ID) => ({
  title: "Новый тест преподавателя",
  subject_id: subjectId,
  question_ids: [questionId],
});

const teacherUser = { id: TEACHER_ID, email: "teacher@example.test" };
const adminUser = { id: ADMIN_ID, email: "admin@example.test" };

/* ------------------------------ GAP-3 ---------------------------------- */

test("GAP-3: преподаватель + предмет не из teacher_subjects → 403 FORBIDDEN, создано 0 строк", async () => {
  const state = setup(teacherUser);
  const result = await request("POST", "/api/v1/teacher/tests", createBody(SUBJECT_FOREIGN));

  assert.equal(result.status, 403, JSON.stringify(result.body));
  assert.equal(result.body.ok, false);
  assert.equal(result.body.error.code, "FORBIDDEN");
  assert.match(result.body.error.message, /не назначен/i);

  const read = state.queries.find((query) => query.table === "teacher_subjects");
  assert.ok(read, "набор teacher_subjects читался");
  assert.ok(read.filters.includes(`teacher_id eq ${JSON.stringify(TEACHER_ID)}`));

  assert.equal(state.tables.tests.length, 1, "новый тест не создан");
  assert.equal(state.tables.questions.length, 0, "вопросы не скопированы в каталог");
  assert.equal(state.tables.test_questions.length, 0, "связи теста не созданы");
  assert.equal(state.mutations.length, 0, "ни одной записи в базу");
});

test("GAP-3: преподаватель + назначенный предмет → 201, тест создан", async () => {
  const state = setup(teacherUser);
  const result = await request("POST", "/api/v1/teacher/tests", createBody(SUBJECT_ASSIGNED));

  assert.equal(result.status, 201, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  assert.equal(result.body.data.test.subject_id, SUBJECT_ASSIGNED);
  assert.equal(result.body.data.question_count, 1);
  assert.equal(state.tables.tests.length, 2, "создан один новый тест");
  assert.equal(state.tables.questions.length, 1, "вопрос скопирован");
  assert.equal(state.tables.test_questions.length, 1, "связь теста создана");
});

test("GAP-3: админ не ограничен teacher_subjects — тест по любому существующему предмету создаётся", async () => {
  const state = setup(adminUser);
  const result = await request("POST", "/api/v1/teacher/tests", createBody(SUBJECT_FOREIGN, QUESTION_ADMIN_ID));

  assert.equal(result.status, 201, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  assert.equal(result.body.data.test.subject_id, SUBJECT_FOREIGN);
  assert.equal(state.tables.tests.length, 2, "тест создан админом");
  assert.equal(
    state.queries.some((query) => query.table === "teacher_subjects"),
    false,
    "у админа teacher_subjects не спрашивается",
  );
});

/* ------------------------------ GAP-5 ---------------------------------- */

test("GAP-5: владелец-не-преподаватель (студент) → 422, владелец теста не изменён", async () => {
  const state = setup(adminUser);
  const result = await request("PATCH", `/api/v1/teacher/tests/${TEST_ID}/owner`, { teacher_id: STUDENT_ID });

  assert.equal(result.status, 422, JSON.stringify(result.body));
  assert.equal(result.body.ok, false);
  assert.equal(result.body.error.code, "VALIDATION_ERROR");
  assert.match(result.body.error.message, /только преподавател/i);

  assert.equal(state.tables.tests[0].created_by, ADMIN_ID, "created_by прежний");
  assert.equal(
    state.mutations.some((mutation) => mutation.table === "tests"),
    false,
    "записи в tests не было",
  );
});

test("GAP-5: владелец-преподаватель → 200, created_by обновлён", async () => {
  const state = setup(adminUser);
  const result = await request("PATCH", `/api/v1/teacher/tests/${TEST_ID}/owner`, { teacher_id: TEACHER_ID });

  // TEACHER_ID — преподаватель: проверка роли пропускает.
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  assert.equal(result.body.data.test.created_by, TEACHER_ID);
  assert.equal(state.tables.tests[0].created_by, TEACHER_ID);
});

/* ------------------------------ GAP-4 ---------------------------------- */

test("GAP-4: POST /teacher/review/open-answers закрыт teacher.submissions.grade по реестру", async () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(join(here, "../src/routes/teacher/review.ts"), "utf8");
  const postStart = source.indexOf('review.post("/review/open-answers"');
  assert.ok(postStart >= 0, "маршрут POST найден");
  const gate = source.slice(postStart, postStart + 400);
  assert.match(gate, /requireTeachingCapability\(c, "teacher\.submissions\.grade"\)/);
  assert.doesNotMatch(gate, /teacher\.content\.manage/);

  // Реестр ролей: у teacher эта capability есть — доступ не сломан.
  const shared = readFileSync(join(here, "../../../src/shared/permissions/index.ts"), "utf8");
  const teacherBlock = shared.slice(
    shared.indexOf("const TEACHER_CAPABILITIES"),
    shared.indexOf("const MODERATOR_CAPABILITIES"),
  );
  assert.match(teacherBlock, /"teacher\.submissions\.grade"/, "teacher держит capability");
});

test("GAP-4: студент (без teacher.submissions.grade) получает 403 на POST /teacher/review/open-answers", async () => {
  setup({ id: STUDENT_ID, email: "student@example.test" });
  const result = await request("POST", "/api/v1/teacher/review/open-answers", {
    kind: "preparation",
    id: ANSWER_ID,
    is_correct: true,
  });
  assert.equal(result.status, 403, JSON.stringify(result.body));
  assert.equal(result.body.error.code, "FORBIDDEN");
});

test("GAP-4: преподаватель проходит гейт capability (доходит до поиска ответа → 404)", async () => {
  setup(teacherUser);
  const result = await request("POST", "/api/v1/teacher/review/open-answers", {
    kind: "preparation",
    id: ANSWER_ID,
    is_correct: true,
  });
  assert.equal(result.status, 404, JSON.stringify(result.body));
  assert.equal(result.body.error.code, "NOT_FOUND");
});
