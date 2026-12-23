/**
 * TEACHER-COUNT-LIVE (pack-313): счётчик вопросов в списке тестов преподавателя.
 *
 * Дефект: `GET /teacher/tests` считал `question_count` по всем строкам
 * `test_questions` теста, включая связи с архивными и неопубликованными
 * вопросами (в прод-БД у `histology-mbh:embryology` 129 связей при 67 живых).
 * Тест поднимает настоящий Hono-роут с фейковым Supabase и проверяет:
 *  - тест с 3 живыми и 2 архивными связями получает question_count = 3;
 *  - связи с неопубликованными вопросами тоже не считаются;
 *  - фильтр ушёл в запрос (`questions!inner` + is_published/archived_at),
 *    а не отбросил строки уже после выборки;
 *  - пагинация связей `range(from, from+999)` сохранена: хвост сверх 1000
 *    живых связей дочитывается и попадает в счётчик.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "teacher@example.com" };

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_TEACHER_TESTS__;
  c.set("user", state.user);
  c.set("accessToken", "fake-access-token");
  c.set("supabase", state.db);
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* fall through */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/middleware/auth.ts")) {
      return { format: "module", source: AUTH_STUB, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/* --------------------------- фейковый Supabase --------------------------- */

const at = (row, path) => path.split(".").reduce((acc, key) => (acc == null ? acc : acc[key]), row);

function makeDb(tables = {}) {
  const state = { user: USER, queries: [], calls: [] };

  const table = (name) => {
    const equals = {};
    const nulls = {};
    const orders = [];
    let inFilter = null;
    let selectColumns = "";
    let from = null;
    let to = null;
    let limit = null;

    const builder = {
      select(columns) { selectColumns = String(columns || ""); return builder; },
      eq(column, value) { equals[column] = value; return builder; },
      is(column, value) { nulls[column] = value; return builder; },
      in(column, values) { inFilter = { column, values }; return builder; },
      order(column, options = {}) { orders.push([column, options]); return builder; },
      limit(value) { limit = value; return builder; },
      range(start, end) { from = start; to = end; return builder; },
      maybeSingle() { return execute().then((result) => ({ ...result, data: result.data?.[0] ?? null })); },
      then(resolve, reject) {
        return execute().then(resolve, reject);
      },
      get [Symbol.toStringTag]() { return "FakeQuery"; },
    };

    function rowsMatching() {
      const cfg = tables[name] || { rows: [] };
      // `!inner`: строка без вложенного объекта в ответ PostgREST не попадает,
      // а фильтры по `questions.*` отбрасывают её как при inner join.
      const rows = selectColumns.includes("questions!inner")
        ? (cfg.rows || []).filter((row) => row && row.questions != null)
        : (cfg.rows || []);
      return filterRows(rows);
    }

    function filterRows(rows) {
      return rows.filter((row) => {
        for (const [column, value] of Object.entries(equals)) {
          const actual = at(row, column);
          if (actual === undefined) return false;
          if (String(actual) !== String(value)) return false;
        }
        for (const [column, value] of Object.entries(nulls)) {
          const actual = at(row, column);
          if (value === null && actual !== null && actual !== undefined) return false;
        }
        if (inFilter && !inFilter.values.some((value) => String(at(row, inFilter.column)) === String(value))) return false;
        return true;
      });
    }

    async function execute() {
      state.queries.push(name);
      state.calls.push({
        table: name,
        select: selectColumns,
        equals: { ...equals },
        nulls: { ...nulls },
        inFilter,
        range: [from, to],
        limit,
      });
      const cfg = tables[name] || { rows: [] };
      if (cfg.error) return { data: null, count: null, error: cfg.error };
      const rows = rowsMatching();
      if (orders.length) {
        rows.sort((left, right) => {
          for (const [column, options] of orders) {
            const a = at(left, column);
            const b = at(right, column);
            if (a === b) continue;
            if (a == null) return 1;
            if (b == null) return -1;
            const cmp = a > b ? 1 : -1;
            return options.ascending === false ? -cmp : cmp;
          }
          return 0;
        });
      }
      const start = from ?? 0;
      const end = to ?? (limit != null ? start + limit - 1 : rows.length - 1);
      return { data: rows.slice(start, end + 1), count: null, error: null };
    }

    return builder;
  };

  state.db = { from: table };
  return state;
}

async function listTeacherTests(state) {
  globalThis.__MBH_TEACHER_TESTS__ = state;
  const { default: teacher } = await import("../src/routes/teacher/tests.ts");
  const app = new Hono();
  app.route("/api/v1/teacher", teacher);
  const response = await app.request("/api/v1/teacher/tests", {}, {});
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.ok, true, JSON.stringify(body));
  return body.data;
}

/* ------------------------------- фикстуры -------------------------------- */

const TEST_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_TEST_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const HEADER_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function testRow(id, title, createdAt = "2026-01-01T00:00:00.000Z") {
  return {
    id,
    title,
    subject_id: null,
    is_published: true,
    teacher_visible: true,
    created_by: USER.id,
    created_at: createdAt,
    archived_at: null,
    subjects: { name: "Гистология" },
  };
}

function link(testId, index, question = {}) {
  return {
    test_id: testId,
    question_id: `${testId.slice(0, 4)}-q${String(index).padStart(6, "0")}`,
    questions: {
      id: `${testId.slice(0, 4)}-q${String(index).padStart(6, "0")}`,
      is_published: true,
      archived_at: null,
      ...question,
    },
  };
}

const live = (testId, index) => link(testId, index);
const archived = (testId, index) => link(testId, index, { archived_at: "2026-02-01T00:00:00.000Z" });
const unpublished = (testId, index) => link(testId, index, { is_published: false });

function baseTables(testQuestions) {
  return {
    user_roles: { rows: [{ user_id: USER.id, roles: { code: "teacher" } }] },
    teacher_subjects: { rows: [] },
    subjects: { rows: [] },
    tests: {
      rows: [
        testRow(TEST_ID, "Эмбриология", "2026-01-02T00:00:00.000Z"),
        testRow(OTHER_TEST_ID, "Без вопросов", "2026-01-01T00:00:00.000Z"),
      ],
    },
    test_questions: { rows: testQuestions },
  };
}

/* --------------------------------- тесты --------------------------------- */

test("pack-313: тест с 3 живыми и 2 архивными связями получает question_count = 3", async () => {
  const links = [
    live(TEST_ID, 1),
    live(TEST_ID, 2),
    live(TEST_ID, 3),
    archived(TEST_ID, 4),
    archived(TEST_ID, 5),
  ];
  const state = makeDb(baseTables(links));

  const data = await listTeacherTests(state);
  const byId = new Map(data.items.map((item) => [item.id, item]));
  assert.equal(byId.get(TEST_ID).question_count, 3, "архивные вопросы в счётчик не входят");
  assert.equal(byId.get(OTHER_TEST_ID).question_count, 0);
  assert.equal(data.total, 2);
});

test("pack-313: неопубликованные вопросы тоже не считаются", async () => {
  const links = [
    live(TEST_ID, 1),
    live(TEST_ID, 2),
    archived(TEST_ID, 3),
    unpublished(TEST_ID, 4),
    unpublished(TEST_ID, 5),
  ];
  const state = makeDb(baseTables(links));

  const data = await listTeacherTests(state);
  assert.equal(data.items.find((item) => item.id === TEST_ID).question_count, 2);
});

test("pack-313: фильтр живых вопросов уходит в запрос test_questions", async () => {
  const state = makeDb(baseTables([live(TEST_ID, 1), archived(TEST_ID, 2)]));

  await listTeacherTests(state);
  const reads = state.calls.filter((call) => call.table === "test_questions");
  assert.equal(reads.length, 1, "один чанк — один запрос связей");
  const [read] = reads;
  assert.match(read.select, /questions!inner\(/, "встроенная таблица читается через !inner");
  assert.equal(String(read.equals["questions.is_published"]), "true", "живость проверяется в SQL");
  assert.ok("questions.archived_at" in read.nulls, "архивность проверяется в SQL");
  assert.equal(read.nulls["questions.archived_at"], null);
  assert.deepEqual(
    [...read.inFilter.values].sort(),
    [TEST_ID, OTHER_TEST_ID].sort(),
    "чанк тестов ушёл в .in(test_id)",
  );
  assert.deepEqual(read.range, [0, 999], "страница связей прежняя: до 1000 строк");
});

test("pack-313: пагинация связей дочитывает живые вопросы сверх 1000 строк", async () => {
  const links = [
    ...Array.from({ length: 1005 }, (_, index) => live(HEADER_ID, index + 1)),
    ...Array.from({ length: 40 }, (_, index) => archived(HEADER_ID, 2000 + index)),
  ];
  const tables = baseTables(links);
  tables.tests.rows = [testRow(HEADER_ID, "Большой тест")];
  const state = makeDb(tables);

  const data = await listTeacherTests(state);
  assert.equal(data.items.length, 1);
  assert.equal(data.items[0].question_count, 1005, "хвост за пределами первых 1000 строк посчитан");

  const reads = state.calls.filter((call) => call.table === "test_questions");
  assert.ok(reads.length >= 2, "связей больше страницы — запросов несколько");
  assert.deepEqual(reads[0].range, [0, 999]);
  assert.deepEqual(reads[1].range, [1000, 1999], "вторая страница продолжает range, а не начинается заново");
  assert.ok(
    reads.every((call) => String(call.equals["questions.is_published"]) === "true"),
    "фильтр живых вопросов применяется на каждой странице",
  );
});
