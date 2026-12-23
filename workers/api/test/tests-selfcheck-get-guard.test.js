/**
 * SELF-CHECK-GET-GUARD (pack-298): `GET /tests/:id?mode=control|exam` для
 * теста из одних самопроверок отдаёт **422 `NO_GRADABLE_QUESTIONS`**, а не
 * 200 с `questions: []`.
 *
 * До этого guard'а карточка теста (экран до нажатия «Начать») у пяти тестов
 * «Физическая химия · Самопроверка 1–5» (все вопросы `answer_status =
 * 'self_check'`) была пустой: политика B-109 выбрасывает самопроверки из
 * выборки `control`/`exam`, а роут всё равно отвечал 200. Старт попытки уже
 * отвечал 422 (pack-297, `04-attempts.ts:116-143`) — теперь конверт тот же на
 * обоих входах.
 *
 * `solution` (вопросы с пометкой `answer_status: "self_check"`), обычная
 * подготовка (без `mode`) и тест без единого опубликованного вопроса не
 * затронуты.
 *
 * Проверяем настоящее поведение роутера на фейковом Supabase — тем же
 * приёмом, что `tests-answer-status.test.js` (свой файл и своё состояние).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.com" };
const TEST_ID = "d4000000-0000-4000-8000-000000000001";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_SELFCHECK_GET__;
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
  const state = { user: USER, db: null, calls: [] };

  const table = (name) => {
    const equals = {};
    const nulls = [];
    const nots = [];
    const orders = [];
    let inFilter = null;
    let limit = null;
    let range = null;
    let single = false;
    let head = false;
    let countMode = false;

    const builder = {
      select(_columns, options = {}) {
        if (options.head) head = true;
        if (options.count) countMode = true;
        return builder;
      },
      eq(column, value) { equals[column] = value; return builder; },
      is(column, value) { nulls.push([column, value]); return builder; },
      not(column, operator, value) { nots.push([column, operator, value]); return builder; },
      in(column, values) { inFilter = { column, values }; return builder; },
      order(column, options = {}) { orders.push([column, options]); return builder; },
      limit(value) { limit = value; return builder; },
      // PostgREST-совместимый range: состав банка грузится страницами по 500.
      range(from, to) { range = [from, to]; return builder; },
      maybeSingle() { single = true; return builder; },
      then(resolve, reject) { return execute().then(resolve, reject); },
    };

    function rowsMatching() {
      const cfg = tables[name] || { rows: [] };
      let rows = (cfg.rows || []).filter((row) => {
        for (const [column, value] of Object.entries(equals)) {
          const actual = at(row, column);
          if (actual === undefined || String(actual) !== String(value)) return false;
        }
        for (const [column, value] of nulls) {
          const actual = at(row, column);
          if (value === null ? actual !== null && actual !== undefined : String(actual) !== String(value)) return false;
        }
        for (const [column, operator] of nots) {
          const actual = at(row, column);
          if (operator === "is" && (actual === null || actual === undefined)) return false;
        }
        if (inFilter && !inFilter.values.some((value) => String(at(row, inFilter.column)) === String(value))) return false;
        return true;
      });
      if (orders.length) {
        rows = [...rows].sort((left, right) => {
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
      return rows;
    }

    async function execute() {
      state.calls.push({ table: name, equals: { ...equals }, inFilter });
      const cfg = tables[name] || { rows: [] };
      if (cfg.error) return { data: null, count: null, error: cfg.error };
      const rows = rowsMatching();
      if (head) return { data: null, count: rows.length, error: null };
      if (single) return { data: rows[0] ?? null, count: countMode ? rows.length : null, error: null };
      const sliced = limit != null ? rows.slice(0, limit) : rows;
      if (range) {
        const [from, to] = range;
        return { data: sliced.slice(from, to + 1), count: countMode ? rows.length : null, error: null };
      }
      return { data: sliced, count: countMode ? rows.length : null, error: null };
    }

    return builder;
  };

  state.db = { from: table, rpc: async () => ({ data: null, error: null }) };
  return state;
}

/* ------------------------------- фикстуры -------------------------------- */

const KNOWN_ID = "c4000000-0000-4000-8000-000000000001";
const SELF_CHECK_1_ID = "c4000000-0000-4000-8000-000000000002";
const SELF_CHECK_2_ID = "c4000000-0000-4000-8000-000000000003";
const MISSING_ID = "c4000000-0000-4000-8000-000000000004";

const option = (label, correct) => ({ key: null, label, correct });

function question(id, opts = {}) {
  return {
    id,
    subject_id: null,
    module_id: null,
    topic_id: null,
    type: opts.type ?? "mcq",
    text: opts.text ?? `Вопрос ${id}`,
    answer: opts.answer ?? "",
    options: opts.options ?? [],
    explanation: null,
    media: null,
    difficulty: null,
    is_published: true,
    archived_at: null,
    answer_status: opts.answer_status ?? "known",
    topic: null,
  };
}

const KNOWN = question(KNOWN_ID, {
  options: [option("Альфа", true), option("Бета", false)],
  answer: "Альфа",
});
// B-109: вопрос-самопроверка физхимии — эталона нет и не будет.
const SELF_CHECK_1 = question(SELF_CHECK_1_ID, { type: "open", answer: "", answer_status: "self_check" });
const SELF_CHECK_2 = question(SELF_CHECK_2_ID, { type: "open", answer: "", answer_status: "self_check" });
// Дефект данных: эталона нет, статус missing.
const MISSING = question(MISSING_ID, { answer: "", answer_status: "missing" });

const SELF_CHECK_ONLY = [SELF_CHECK_1, SELF_CHECK_2];
const SELF_CHECK_AND_KNOWN = [SELF_CHECK_1, KNOWN, SELF_CHECK_2];
const MISSING_ONLY = [MISSING];

const TEST_ROW = {
  id: TEST_ID,
  title: "Физическая химия · Самопроверка 1",
  subject_id: null,
  module_id: null,
  topic_id: null,
  time_limit_sec: 600,
  max_attempts: 1,
  is_published: true,
  created_at: "2026-01-01T00:00:00.000Z",
  source_key: "src:298",
  order_index: 0,
  variant_number: null,
  variant_total: null,
  archived_at: null,
};

function stateFor(questions) {
  const links = questions.map((row, index) => ({ test_id: TEST_ID, question_id: row.id, order_index: index, question: row }));
  return makeDb({
    tests: { rows: [TEST_ROW] },
    test_questions: { rows: links },
    questions: { rows: questions },
    subjects: { rows: [] },
    group_memberships: { rows: [] },
    test_attempts: { rows: [] },
    test_assignment_students: { rows: [] },
    test_assignments: { rows: [] },
  });
}

async function call(state, path, init = {}) {
  globalThis.__MBH_SELFCHECK_GET__ = state;
  const { default: tests } = await import("../src/routes/tests.ts");
  const app = new Hono();
  app.route("/api/v1/tests", tests);
  const response = await app.request(`/api/v1/tests${path}`, init, {});
  return { response, body: await response.json() };
}

const ids = (questions) => questions.map((item) => item.id).sort();

/* --------------------------------- тесты --------------------------------- */

test("контроль: тест из одних самопроверок — 422 NO_GRADABLE_QUESTIONS, а не 200 с questions: []", async () => {
  const { response, body } = await call(stateFor(SELF_CHECK_ONLY), `/${TEST_ID}?mode=control`);
  assert.equal(response.status, 422, JSON.stringify(body));
  assert.equal(body.ok, false);
  assert.equal(body.error?.code, "NO_GRADABLE_QUESTIONS");
  assert.match(String(body.error?.message || ""), /самопровер/);
  assert.match(String(body.error?.message || ""), /режиме решения/);
  assert.equal(typeof body.requestId, "string", "конверт тот же fail(): requestId на месте");
  assert.equal(body.data, undefined, "пустая выдача клиенту не отдаётся");
});

test("экзамен: тест из одних самопроверок — 422 NO_GRADABLE_QUESTIONS", async () => {
  const { response, body } = await call(stateFor(SELF_CHECK_ONLY), `/${TEST_ID}?mode=exam`);
  assert.equal(response.status, 422, JSON.stringify(body));
  assert.equal(body.ok, false);
  assert.equal(body.error?.code, "NO_GRADABLE_QUESTIONS");
  assert.equal(body.data, undefined);
});

test("контроль: тест только из missing-вопросов — тоже 422, а не пустая выборка", async () => {
  const { response, body } = await call(stateFor(MISSING_ONLY), `/${TEST_ID}?mode=control`);
  assert.equal(response.status, 422, JSON.stringify(body));
  assert.equal(body.error?.code, "NO_GRADABLE_QUESTIONS");
});

test("конверт 422 совпадает с конвертом старта попытки (код и текст — из answer-status.ts)", async () => {
  const { NO_GRADABLE_QUESTIONS, SELF_CHECK_ONLY_MESSAGE } = await import("../src/routes/tests/answer-status.ts");
  const { response, body } = await call(stateFor(SELF_CHECK_ONLY), `/${TEST_ID}?mode=control`);
  assert.equal(response.status, 422);
  assert.equal(body.error?.code, NO_GRADABLE_QUESTIONS);
  assert.equal(body.error?.message, SELF_CHECK_ONLY_MESSAGE);
});

test("решение: тест из одних самопроверок — 200, вопросы с пометкой answer_status=self_check", async () => {
  const { response, body } = await call(stateFor(SELF_CHECK_ONLY), `/${TEST_ID}?mode=solution`);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.ok, true);
  assert.deepEqual(ids(body.data.questions), [SELF_CHECK_1_ID, SELF_CHECK_2_ID]);
  for (const item of body.data.questions) assert.equal(item.answer_status, "self_check");
});

test("контроль: есть хотя бы один вопрос с эталоном — 200, самопроверок в questions нет", async () => {
  const { response, body } = await call(stateFor(SELF_CHECK_AND_KNOWN), `/${TEST_ID}?mode=control`);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.ok, true);
  assert.deepEqual(ids(body.data.questions), [KNOWN_ID]);
  assert.equal(body.data.questions.some((item) => item.id === SELF_CHECK_1_ID), false);
  assert.equal(body.data.questions.some((item) => item.id === SELF_CHECK_2_ID), false);
});

test("экзамен: есть хотя бы один вопрос с эталоном — 200, самопроверок нет", async () => {
  const { response, body } = await call(stateFor(SELF_CHECK_AND_KNOWN), `/${TEST_ID}?mode=exam`);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(ids(body.data.questions), [KNOWN_ID]);
});

test("без mode: поведение прежнее — 200 и самопроверки без пометок", async () => {
  const { response, body } = await call(stateFor(SELF_CHECK_ONLY), `/${TEST_ID}`);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(ids(body.data.questions), [SELF_CHECK_1_ID, SELF_CHECK_2_ID]);
  for (const item of body.data.questions) assert.equal(item.answer_status, undefined);
});

test("тест без опубликованных вопросов: это не «одни самопроверки» — 200 остаётся", async () => {
  const { response, body } = await call(stateFor([]), `/${TEST_ID}?mode=control`);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(body.data.questions, []);
});
