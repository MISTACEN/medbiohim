/**
 * SELF-CHECK-GUARD (pack-297): в строгом режиме (`control`/`exam`) роут не
 * отдаёт попытку с `questions: []`, когда все вопросы теста — самопроверки
 * без эталона (`answer_status = 'self_check'`, пять тестов «Физическая химия ·
 * Самопроверка 1–5», 141 вопрос).
 *
 * Политика B-109 (`answer-status.ts`) выбрасывает такие вопросы из выборки
 * `control`/`exam`. Если после фильтра не осталось ни одного вопроса, это не
 * «тест без вопросов», а тест из одних самопроверок: 422 `NO_GRADABLE_QUESTIONS`
 * и попытка НЕ создаётся (состав теста проверяется до вызова RPC). Второй
 * рубеж — проверка после фильтра: если состав прочитать не удалось, пустая
 * выборка всё равно не уходит клиенту как 200.
 *
 * `solution` и обычная подготовка (без `mode`) не затронуты.
 *
 * Проверяем настоящее поведение роутера на фейковом Supabase — тем же
 * приёмом, что `tests-answer-status.test.js` (свой файл и своё состояние).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.com" };
const TEST_ID = "d3000000-0000-4000-8000-000000000001";
const ATTEMPT_ID = "a3000000-0000-4000-8000-000000000001";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_SELFCHECK_GUARD__;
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

function makeDb(tables = {}, rpc = null) {
  const state = { user: USER, db: null, calls: [], rpcCalls: [] };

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
      // PostgREST-совместимый range: состав теста читается страницами по 500.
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
      state.calls.push({ table: name, equals: { ...equals } });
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

  state.db = {
    from: table,
    rpc: async (name, args) => {
      state.rpcCalls.push(name);
      return rpc ? rpc(name, args) : { data: null, error: null };
    },
  };
  return state;
}

/* ------------------------------- фикстуры -------------------------------- */

const KNOWN_ID = "c3000000-0000-4000-8000-000000000001";
const SELF_CHECK_1_ID = "c3000000-0000-4000-8000-000000000002";
const SELF_CHECK_2_ID = "c3000000-0000-4000-8000-000000000003";
const MISSING_ID = "c3000000-0000-4000-8000-000000000004";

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

const option = (label, correct) => ({ key: null, label, correct });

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
  source_key: "src:297",
  order_index: 0,
  archived_at: null,
};

function stateWithAttemptRpc(questions, { testQuestionsError = null } = {}) {
  const links = questions.map((row, index) => ({ test_id: TEST_ID, order_index: index, question: row }));
  const rpc = async (name) => {
    if (name !== "medbiohim_start_test_attempt") return { data: null, error: null };
    return {
      data: {
        ok: true,
        data: {
          attempt: {
            id: ATTEMPT_ID,
            test_id: TEST_ID,
            user_id: USER.id,
            status: "in_progress",
            started_at: "2026-12-23T10:00:00.000Z",
          },
          resumed: false,
          questions: questions.map((row) => ({ id: row.id, text: row.text, answer: row.answer, options: row.options })),
        },
      },
      error: null,
    };
  };
  return makeDb(
    {
      tests: { rows: [TEST_ROW] },
      test_questions: testQuestionsError ? { rows: links, error: testQuestionsError } : { rows: links },
      questions: { rows: questions },
      subjects: { rows: [] },
      group_memberships: { rows: [] },
      test_attempts: { rows: [] },
      test_assignment_students: { rows: [] },
      test_assignments: { rows: [] },
    },
    rpc,
  );
}

async function call(state, path, init = {}) {
  globalThis.__MBH_SELFCHECK_GUARD__ = state;
  const { default: tests } = await import("../src/routes/tests.ts");
  const app = new Hono();
  app.route("/api/v1/tests", tests);
  const response = await app.request(`/api/v1/tests${path}`, init, {});
  return { response, body: await response.json() };
}

const ids = (questions) => questions.map((item) => item.id).sort();
const START_RPC = "medbiohim_start_test_attempt";
const startCalls = (state) => state.rpcCalls.filter((name) => name === START_RPC).length;
const post = { method: "POST" };

/* --------------------------------- тесты --------------------------------- */

test("контроль: тест из одних самопроверок — 422, попытка не создаётся", async () => {
  const state = stateWithAttemptRpc(SELF_CHECK_ONLY);
  const { response, body } = await call(state, `/${TEST_ID}/attempts?mode=control`, post);
  assert.equal(response.status, 422, JSON.stringify(body));
  assert.equal(body.ok, false);
  assert.equal(body.error?.code, "NO_GRADABLE_QUESTIONS");
  assert.match(String(body.error?.message || ""), /самопровер/);
  assert.match(String(body.error?.message || ""), /режиме решения/);
  assert.equal(body.data, undefined, "пустая попытка клиенту не отдаётся");
  assert.equal(startCalls(state), 0, "RPC старта не вызывался — попытка не создана");
});

test("экзамен: тест из одних самопроверок — 422, попытка не создаётся", async () => {
  const state = stateWithAttemptRpc(SELF_CHECK_ONLY);
  const { response, body } = await call(state, `/${TEST_ID}/attempts?mode=exam`, post);
  assert.equal(response.status, 422, JSON.stringify(body));
  assert.equal(body.error?.code, "NO_GRADABLE_QUESTIONS");
  assert.equal(startCalls(state), 0, "RPC старта не вызывался — попытка не создана");
});

test("алиас /:id/start: тот же 422 в контроле", async () => {
  const state = stateWithAttemptRpc(SELF_CHECK_ONLY);
  const { response, body } = await call(state, `/${TEST_ID}/start?mode=control`, post);
  assert.equal(response.status, 422, JSON.stringify(body));
  assert.equal(body.error?.code, "NO_GRADABLE_QUESTIONS");
  assert.equal(startCalls(state), 0);
});

test("тест только из missing-вопросов: тоже 422, а не пустая выборка", async () => {
  const state = stateWithAttemptRpc(MISSING_ONLY);
  const { response, body } = await call(state, `/${TEST_ID}/attempts?mode=control`, post);
  assert.equal(response.status, 422, JSON.stringify(body));
  assert.equal(body.error?.code, "NO_GRADABLE_QUESTIONS");
  assert.equal(startCalls(state), 0);
});

test("контроль: есть хотя бы один вопрос с эталоном — 200, самопроверок в questions нет", async () => {
  const state = stateWithAttemptRpc(SELF_CHECK_AND_KNOWN);
  const { response, body } = await call(state, `/${TEST_ID}/attempts?mode=control`, post);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.ok, true);
  assert.deepEqual(ids(body.data.questions), [KNOWN_ID]);
  assert.equal(body.data.questions.some((item) => item.id === SELF_CHECK_1_ID), false);
  assert.equal(body.data.questions.some((item) => item.id === SELF_CHECK_2_ID), false);
  assert.equal(startCalls(state), 1);
});

test("экзамен: есть вопрос с эталоном — 200, самопроверок в questions нет", async () => {
  const state = stateWithAttemptRpc(SELF_CHECK_AND_KNOWN);
  const { response, body } = await call(state, `/${TEST_ID}/attempts?mode=exam`, post);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(ids(body.data.questions), [KNOWN_ID]);
});

test("решение: тест из одних самопроверок — 200, вопросы с пометкой answer_status=self_check", async () => {
  const state = stateWithAttemptRpc(SELF_CHECK_ONLY);
  const { response, body } = await call(state, `/${TEST_ID}/attempts?mode=solution`, post);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(ids(body.data.questions), [SELF_CHECK_1_ID, SELF_CHECK_2_ID]);
  for (const item of body.data.questions) assert.equal(item.answer_status, "self_check");
  assert.equal(startCalls(state), 1);
  const compositionReads = state.calls.filter((entry) => entry.table === "test_questions").length;
  assert.equal(compositionReads, 0, "в решении состав теста до RPC не перечитывается");
});

test("подготовка (без mode): поведение прежнее — 200 и вопросы без пометок", async () => {
  const state = stateWithAttemptRpc(SELF_CHECK_ONLY);
  const { response, body } = await call(state, `/${TEST_ID}/attempts`, post);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(ids(body.data.questions), [SELF_CHECK_1_ID, SELF_CHECK_2_ID]);
  for (const item of body.data.questions) assert.equal(item.answer_status, undefined);
  assert.equal(startCalls(state), 1);
});

test("второй рубеж: состав теста не прочитался — после фильтра всё равно 422, а не questions: []", async () => {
  const state = stateWithAttemptRpc(SELF_CHECK_ONLY, { testQuestionsError: { message: "permission denied" } });
  const { response, body } = await call(state, `/${TEST_ID}/attempts?mode=control`, post);
  assert.equal(response.status, 422, JSON.stringify(body));
  assert.equal(body.error?.code, "NO_GRADABLE_QUESTIONS");
  assert.equal(body.data, undefined);
  assert.equal(startCalls(state), 1, "RPC вызван: состав до старта проверить нечем");
});

test("allQuestionsWithoutAnswer: все без эталона — true, пусто и смесь — false", async () => {
  const { allQuestionsWithoutAnswer } = await import("../src/routes/tests/answer-status.ts");
  assert.equal(allQuestionsWithoutAnswer(SELF_CHECK_ONLY), true);
  assert.equal(allQuestionsWithoutAnswer(MISSING_ONLY), true);
  assert.equal(allQuestionsWithoutAnswer(SELF_CHECK_AND_KNOWN), false);
  assert.equal(allQuestionsWithoutAnswer([]), false);
  assert.equal(allQuestionsWithoutAnswer(null), false);
});
