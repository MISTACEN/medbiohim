/**
 * B-109: вопрос без эталона (`answer_status = 'missing'`) не оценивается.
 *
 * В контроле и экзамене такой вопрос не должен попадать в выборку попытки:
 * студент тратит на него время, а в зачёт он не идёт (миграция
 * `20261207150000_b109_exclude_missing_from_score.sql` его исключает).
 * В режиме решения вопрос остаётся — но с пометкой `answer_status: "missing"`,
 * чтобы интерфейс не обещал проверку.
 *
 * Проверяем настоящее поведение роутера на фейковом Supabase: оба входа в
 * попытку — карточка теста (`GET /tests/:id`) и старт (`POST /tests/:id/start`).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.com" };
const TEST_ID = "d2000000-0000-4000-8000-000000000001";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_ANSWER_STATUS__;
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
      // PostgREST-совместимый range: страницы банка грузятся по 500 строк,
      // поэтому мок обязан уметь отдавать срез, иначе 503 вместо данных.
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

  state.db = { from: table, rpc: rpc || (async () => ({ data: null, error: null })) };
  return state;
}

/* ------------------------------- фикстуры -------------------------------- */

const option = (label, correct) => ({ key: null, label, correct });

function question(id, opts) {
  return {
    id,
    subject_id: null,
    module_id: null,
    topic_id: null,
    type: opts.type ?? "mcq",
    text: opts.text ?? `Вопрос ${id}`,
    answer: opts.answer ?? "",
    options: opts.options,
    explanation: null,
    media: null,
    difficulty: null,
    is_published: true,
    archived_at: null,
    answer_status: opts.answer_status ?? "known",
    topic: null,
  };
}

const KNOWN_ID = "c2000000-0000-4000-8000-000000000001";
const MISSING_ID = "c2000000-0000-4000-8000-000000000002";
const KNOWN2_ID = "c2000000-0000-4000-8000-000000000003";
// B-109: вопрос-самопроверка физхимии — эталона нет и не будет.
const SELF_CHECK_ID = "c2000000-0000-4000-8000-000000000004";

const QUESTIONS = [
  question(KNOWN_ID, { options: [option("Альфа", true), option("Бета", false)], answer: "Альфа" }),
  // Эталона нет: миграция B-109 ставит answer_status = 'missing'.
  question(MISSING_ID, { options: [option("Гамма", false), option("Дельта", false)], answer: "", answer_status: "missing" }),
  question(KNOWN2_ID, { options: [option("Эпсилон", true), option("Дзета", false)], answer: "Эпсилон" }),
];

const SELF_CHECK_QUESTION = question(SELF_CHECK_ID, {
  type: "open",
  options: [],
  answer: "",
  answer_status: "self_check",
});
const SELF_CHECK_QUESTIONS = [...QUESTIONS, SELF_CHECK_QUESTION];

const LINKS = QUESTIONS.map((row, index) => ({ test_id: TEST_ID, order_index: index, question: row }));

const TEST_ROW = {
  id: TEST_ID,
  title: "Биохимия: контрольная",
  subject_id: null,
  module_id: null,
  topic_id: null,
  time_limit_sec: 600,
  max_attempts: 1,
  is_published: true,
  created_at: "2026-01-01T00:00:00.000Z",
  source_key: "src:2",
  order_index: 0,
  archived_at: null,
};

function stateWithAttemptRpc(questions = QUESTIONS) {
  const links = questions.map((row, index) => ({ test_id: TEST_ID, order_index: index, question: row }));
  const rpc = async () => ({
    data: {
      ok: true,
      data: {
        attempt: { id: "a2000000-0000-4000-8000-000000000001", test_id: TEST_ID, user_id: USER.id, status: "in_progress" },
        questions: questions.map((row) => ({ id: row.id, text: row.text, answer: row.answer, options: row.options })),
      },
    },
    error: null,
  });
  return makeDb(
    {
      tests: { rows: [TEST_ROW] },
      test_questions: { rows: links },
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
  globalThis.__MBH_ANSWER_STATUS__ = state;
  const { default: tests } = await import("../src/routes/tests.ts");
  const app = new Hono();
  app.route("/api/v1/tests", tests);
  const response = await app.request(`/api/v1/tests${path}`, init, {});
  return { response, body: await response.json() };
}

const ids = (questions) => questions.map((item) => item.id).sort();

/* --------------------------------- тесты --------------------------------- */

test("контроль: вопрос без эталона в выборку не попадает", async () => {
  const { response, body } = await call(stateWithAttemptRpc(), `/${TEST_ID}?mode=control`);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(ids(body.data.questions), [KNOWN_ID, KNOWN2_ID]);
  assert.equal(body.data.questions.some((item) => item.id === MISSING_ID), false);
});

test("экзамен: вопрос без эталона в выборку не попадает", async () => {
  const { response, body } = await call(stateWithAttemptRpc(), `/${TEST_ID}?mode=exam`);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(ids(body.data.questions), [KNOWN_ID, KNOWN2_ID]);
});

test("решение: вопрос остаётся с пометкой answer_status=missing", async () => {
  const { response, body } = await call(stateWithAttemptRpc(), `/${TEST_ID}?mode=solution`);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(ids(body.data.questions), [KNOWN_ID, MISSING_ID, KNOWN2_ID]);
  const missing = body.data.questions.find((item) => item.id === MISSING_ID);
  assert.equal(missing.answer_status, "missing");
  const known = body.data.questions.find((item) => item.id === KNOWN_ID);
  assert.equal(known.answer_status, undefined, "вопрос с эталоном пометку не получает");
});

/* ---- B-109: self_check — вопрос-самопроверка без эталона ---- */

test("self_check: в контроле не попадает в выборку, questions с эталоном не затронуты", async () => {
  const { response, body } = await call(stateWithAttemptRpc(SELF_CHECK_QUESTIONS), `/${TEST_ID}?mode=control`);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(ids(body.data.questions), [KNOWN_ID, KNOWN2_ID]);
  assert.equal(body.data.questions.some((item) => item.id === SELF_CHECK_ID), false);
  assert.equal(body.data.questions.some((item) => item.id === MISSING_ID), false);
});

test("self_check: в экзамене не попадает в выборку", async () => {
  const { response, body } = await call(stateWithAttemptRpc(SELF_CHECK_QUESTIONS), `/${TEST_ID}?mode=exam`);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(ids(body.data.questions), [KNOWN_ID, KNOWN2_ID]);
  assert.equal(body.data.questions.some((item) => item.id === SELF_CHECK_ID), false);
});

test("self_check: в решении остаётся с пометкой answer_status=self_check", async () => {
  const { response, body } = await call(stateWithAttemptRpc(SELF_CHECK_QUESTIONS), `/${TEST_ID}?mode=solution`);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(ids(body.data.questions), [KNOWN_ID, MISSING_ID, KNOWN2_ID, SELF_CHECK_ID]);
  const selfCheck = body.data.questions.find((item) => item.id === SELF_CHECK_ID);
  assert.equal(selfCheck.answer_status, "self_check");
  assert.equal(body.data.questions.find((item) => item.id === MISSING_ID).answer_status, "missing");
  const known = body.data.questions.find((item) => item.id === KNOWN_ID);
  assert.equal(known.answer_status, undefined, "вопрос с эталоном пометку не получает");
});

test("self_check: старт попытки в контроле вычищает вопрос-самопроверку", async () => {
  const { response, body } = await call(
    stateWithAttemptRpc(SELF_CHECK_QUESTIONS),
    `/${TEST_ID}/start?mode=control`,
    { method: "POST" },
  );
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(ids(body.data.questions), [KNOWN_ID, KNOWN2_ID]);
});

test("questionIsMissingAnswer считает статусы без эталона: missing и self_check", async () => {
  const { questionIsMissingAnswer } = await import("../src/routes/tests/answer-status.ts");
  assert.equal(questionIsMissingAnswer({ answer_status: "missing" }), true);
  assert.equal(questionIsMissingAnswer({ answer_status: "self_check" }), true);
  assert.equal(questionIsMissingAnswer({ answer_status: " Self_Check " }), true);
  assert.equal(questionIsMissingAnswer({ answer_status: "known" }), false);
  assert.equal(questionIsMissingAnswer({}), false);
});

test("без режима: поведение прежнее, пометок нет", async () => {
  const { response, body } = await call(stateWithAttemptRpc(), `/${TEST_ID}`);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(ids(body.data.questions), [KNOWN_ID, MISSING_ID, KNOWN2_ID]);
  const missing = body.data.questions.find((item) => item.id === MISSING_ID);
  assert.equal(missing.answer_status, undefined);
});

test("старт попытки в контроле вычищает вопрос без эталона из выдачи", async () => {
  const { response, body } = await call(stateWithAttemptRpc(), `/${TEST_ID}/start?mode=control`, { method: "POST" });
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(ids(body.data.questions), [KNOWN_ID, KNOWN2_ID]);
});

test("старт попытки в решении отдаёт вопрос с пометкой", async () => {
  const { response, body } = await call(stateWithAttemptRpc(), `/${TEST_ID}/start?mode=solution`, { method: "POST" });
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(ids(body.data.questions), [KNOWN_ID, MISSING_ID, KNOWN2_ID]);
  assert.equal(body.data.questions.find((item) => item.id === MISSING_ID).answer_status, "missing");
});

test("неизвестный режим — 422, а не догадка", async () => {
  const { response, body } = await call(stateWithAttemptRpc(), `/${TEST_ID}?mode=trainer`);
  assert.equal(response.status, 422);
  assert.equal(body.error?.code, "VALIDATION");
});

/* ---- режим подготовки из тела запроса (preparation/start) ---- */

test("опыт клиента превращается в режим выдачи", async () => {
  const { normalizeAttemptMode } = await import("../src/routes/tests/answer-status.ts");
  assert.equal(normalizeAttemptMode("prepare"), "");
  assert.equal(normalizeAttemptMode("control"), "control");
  assert.equal(normalizeAttemptMode("exam"), "exam");
  assert.equal(normalizeAttemptMode("solve"), "solution");
  assert.equal(normalizeAttemptMode(undefined), "");
  // Неизвестное значение не угадываем: роут отвечает 422.
  assert.equal(normalizeAttemptMode("full"), null);
  assert.equal(normalizeAttemptMode("trainer"), null);
});

/* ----------------- пагинация банка (лимит max-rows PostgREST) ----------------- */

test("банк больше 1000 вопросов отдаётся целиком, а не обрезанным", async () => {
  // Регрессия: «Все тесты физиологии · мега-микс» — 2260 вопросов, а PostgREST
  // отдаёт максимум 1000 строк за запрос. До пагинации студент видел 1000 и
  // пройти тест целиком не мог. Здесь тот же путь: 1200 связей — ждём 1200.
  const bigTestId = "c2000000-0000-4000-8000-0000000000aa";
  const TEXT = "Как называется структура, обеспечивающая проведение возбуждения?";
  const questions = Array.from({ length: 1200 }, (_, index) => question(
    `c2000001-0000-4000-8000-${String(index).padStart(12, "0")}`,
    { text: `${TEXT} (${index})` },
  ));
  const links = questions.map((row, index) => ({ test_id: bigTestId, order_index: index, question: row }));
  const state = makeDb({
    tests: { rows: [{ ...TEST_ROW, id: bigTestId }] },
    test_questions: { rows: links },
    questions: { rows: questions },
    subjects: { rows: [] },
    group_memberships: { rows: [] },
    test_attempts: { rows: [] },
    test_assignment_students: { rows: [] },
    test_assignments: { rows: [] },
  });

  const { response, body } = await call(state, `/${bigTestId}?view=bank`);

  assert.equal(response.status, 200);
  assert.equal(body.data.questions.length, 1200);
  assert.equal(new Set(body.data.questions.map((item) => item.id)).size, 1200);
});
