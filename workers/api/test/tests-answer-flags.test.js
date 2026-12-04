/**
 * ANSWER-FLAGS-LEAK-2026-12-05: эталон не должен уезжать в браузер до ответа.
 *
 * `GET /tests/:id?view=bank` — режим банка для подготовки, там флаг `correct`
 * законен. Но тот же маршрут обслуживает экран попытки: без проверки контекста
 * студент мог открыть `?view=bank` в DevTools (или втором табе) и увидеть
 * верные варианты ДО ответа. Здесь проверяется настоящее поведение роутера на
 * фейковом Supabase: payload без `correct`, мультивыбор — по `multi`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.com" };
const TEST_ID = "d1000000-0000-4000-8000-000000000001";
const GROUP_ID = "f1000000-0000-4000-8000-000000000001";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_ANSWER_FLAGS__;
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
    let from = null;
    let to = null;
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
      range(start, end) { from = start; to = end; return builder; },
      maybeSingle() { single = true; return builder; },
      then(resolve, reject) { return execute().then(resolve, reject); },
      get [Symbol.toStringTag]() { return "FakeQuery"; },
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
          // assignment-gate считает сданные попытки фильтром `.not("finished_at", "is", null)`.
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
      const start = from ?? 0;
      const end = to ?? (limit != null ? start + limit - 1 : rows.length - 1);
      return { data: rows.slice(start, end + 1), count: countMode ? rows.length : null, error: null };
    }

    return builder;
  };

  state.db = { from: table };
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
    explanation: opts.explanation ?? null,
    media: null,
    difficulty: null,
    is_published: true,
    archived_at: null,
    topic: null,
  };
}

const LINKS = [
  {
    test_id: TEST_ID,
    order_index: 0,
    question: question("q-single", {
      options: [option("Альфа", true), option("Бета", false)],
      explanation: "Альфа — потому что так задумано",
    }),
  },
  {
    test_id: TEST_ID,
    order_index: 1,
    question: question("q-multi", {
      type: "multi",
      options: [option("Гамма", true), option("Дельта", true)],
    }),
  },
];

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
  source_key: "src:1",
  order_index: 0,
  archived_at: null,
};

function stateWith({ attempts = [], memberships = [], assignments = [] } = {}) {
  return makeDb({
    tests: { rows: [TEST_ROW] },
    test_questions: { rows: LINKS },
    subjects: { rows: [] },
    group_memberships: { rows: memberships },
    test_attempts: { rows: attempts },
    test_assignment_students: { rows: [] },
    test_assignments: { rows: assignments },
  });
}

async function fetchDetail(state, path) {
  globalThis.__MBH_ANSWER_FLAGS__ = state;
  const { default: tests } = await import("../src/routes/tests.ts");
  const app = new Hono();
  app.route("/api/v1/tests", tests);
  const response = await app.request(`/api/v1/tests${path}`, {}, {});
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return body.data;
}

/** Все пути, где в JSON встречается ключ `correct`. */
function correctFlagPaths(value, path = "$", found = []) {
  if (!value || typeof value !== "object") return found;
  if (Array.isArray(value)) {
    value.forEach((item, index) => correctFlagPaths(item, `${path}[${index}]`, found));
    return found;
  }
  for (const [key, item] of Object.entries(value)) {
    if (key === "correct") found.push(`${path}.${key}`);
    correctFlagPaths(item, `${path}.${key}`, found);
  }
  return found;
}

const ANSWER_FIELDS = ["answer", "answer_display", "answer_resolution", "answer_indexes", "explanation"];

function assertNoAnswers(data, label) {
  assert.deepEqual(correctFlagPaths(data), [], `${label}: в payload не должно быть флага correct`);
  for (const item of data.questions) {
    for (const field of ANSWER_FIELDS) {
      assert.equal(item[field], undefined, `${label}: поле ${field} не отдаётся до проверки`);
    }
  }
}

/* --------------------------------- тесты --------------------------------- */

test("экран попытки: GET /tests/:id не содержит correct ни при каком раскладе", async () => {
  const state = stateWith();
  const data = await fetchDetail(state, `/${TEST_ID}`);

  assert.equal(data.questions.length, 2);
  assertNoAnswers(data, "обычная карточка теста");
  for (const item of data.questions) {
    for (const opt of item.options) {
      assert.deepEqual(Object.keys(opt).sort(), ["key", "label"], "у варианта только key/label");
    }
  }
});

test("?view=bank без попытки и без назначения: разбор остаётся (самоподготовка)", async () => {
  const state = stateWith();
  const data = await fetchDetail(state, `/${TEST_ID}?view=bank`);

  const single = data.questions.find((item) => item.id === "q-single");
  assert.equal(single.options[0].correct, true, "в банке эталон по-прежнему виден");
  assert.equal(single.options[1].correct, false);
  assert.equal(single.answer_indexes[0], 0);
  assert.equal(single.explanation, "Альфа — потому что так задумано");
});

test("?view=bank во время попытки: эталон скрыт, мультивыбор виден по multi", async () => {
  const state = stateWith({
    attempts: [{ id: "a1", test_id: TEST_ID, user_id: USER.id, status: "in_progress" }],
  });
  const data = await fetchDetail(state, `/${TEST_ID}?view=bank`);

  assertNoAnswers(data, "bank view с незавершённой попыткой");
  const multi = data.questions.find((item) => item.id === "q-multi");
  assert.equal(multi.multi, true, "признак множественного выбора остаётся");
  const single = data.questions.find((item) => item.id === "q-single");
  assert.equal(single.multi, false);
});

test("?view=bank по открытому назначению: эталон скрыт даже без начатой попытки", async () => {
  const state = stateWith({
    memberships: [{ group_id: GROUP_ID, user_id: USER.id, is_active: true }],
    assignments: [
      {
        id: "as-1",
        test_id: TEST_ID,
        group_id: GROUP_ID,
        due_at: new Date(Date.now() + 86_400_000).toISOString(),
        max_attempts: null,
      },
    ],
  });
  const data = await fetchDetail(state, `/${TEST_ID}?view=bank`);

  assertNoAnswers(data, "bank view по назначению");
  assert.equal(data.questions.find((item) => item.id === "q-multi").multi, true);
});

test("?view=bank после сдачи: разбор снова доступен", async () => {
  const state = stateWith({
    attempts: [{ id: "a1", test_id: TEST_ID, user_id: USER.id, status: "submitted", finished_at: "2026-01-02T00:00:00.000Z" }],
  });
  const data = await fetchDetail(state, `/${TEST_ID}?view=bank`);

  const single = data.questions.find((item) => item.id === "q-single");
  assert.equal(single.options[0].correct, true, "после сдачи попытки эталон — часть разбора");
});

test("retest по незавершённой попытке не отдаёт снимок с эталоном", async () => {
  const { buildRetestPayload, AttemptNotFinishedError } = await import("../src/routes/tests/06-retest.ts");
  const attemptRow = {
    id: "a1",
    test_id: TEST_ID,
    user_id: USER.id,
    status: "in_progress",
    question_snapshot: LINKS.map((link) => link.question),
    tests: { id: TEST_ID, title: "Биохимия: контрольная", subjects: { name: "Биохимия" } },
  };
  const db = {
    from(name) {
      const filters = {};
      const api = {
        select() { return api; },
        eq(column, value) { filters[column] = value; return api; },
        order() { return api; },
        limit() { return api; },
        maybeSingle() {
          if (name === "test_attempts" && filters.id === "a1") return Promise.resolve({ data: attemptRow, error: null });
          if (name === "test_attempts") return Promise.resolve({ data: null, error: null });
          return Promise.resolve({ data: null, error: null });
        },
        then(resolve) { return Promise.resolve({ data: [], error: null }).then(resolve); },
      };
      return api;
    },
  };

  await assert.rejects(() => buildRetestPayload(db, USER.id, "a1"), AttemptNotFinishedError);
});

test("правило показа эталона: только bank-вид вне контрольного контекста", async () => {
  const { decideAnswerReveal, isMultiAnswerQuestion } = await import("../src/routes/tests/answer-reveal.ts");

  assert.equal(decideAnswerReveal({ bankView: false, inProgress: false, assigned: false }), false);
  assert.equal(decideAnswerReveal({ bankView: true, inProgress: false, assigned: false }), true);
  assert.equal(decideAnswerReveal({ bankView: true, inProgress: true, assigned: false }), false);
  assert.equal(decideAnswerReveal({ bankView: true, inProgress: false, assigned: true }), false);
  assert.equal(decideAnswerReveal({ bankView: true, inProgress: true, assigned: true }), false);

  assert.equal(isMultiAnswerQuestion("multi", false), true);
  assert.equal(isMultiAnswerQuestion("mcq", true), true);
  assert.equal(isMultiAnswerQuestion("mcq", false), false);
  assert.equal(isMultiAnswerQuestion(null, undefined), false);
});

test("разбор сданной попытки: retest отдаёт correct, вердикт — после сдачи", async () => {
  const { buildRetestPayload } = await import("../src/routes/tests/06-retest.ts");
  const attemptRow = {
    id: "a-submitted",
    test_id: TEST_ID,
    user_id: USER.id,
    status: "submitted",
    score: 0,
    max_score: 2,
    percent: 0,
    question_snapshot: LINKS.map((link) => link.question),
    tests: { id: TEST_ID, title: "Биохимия: контрольная", subject_id: null, subjects: { name: "Биохимия" } },
  };
  const db = {
    from(name) {
      const filters = {};
      const api = {
        select() { return api; },
        eq(column, value) { filters[column] = String(value); return api; },
        order() { return api; },
        limit() { return api; },
        maybeSingle() {
          if (name === "test_attempts" && filters.id === "a-submitted") return Promise.resolve({ data: attemptRow, error: null });
          return Promise.resolve({ data: null, error: null });
        },
        then(resolve) {
          // test_answers: обе слабые попытки не зачтены — разбор должен их показать.
          const rows = name === "test_answers"
            ? LINKS.map((link) => ({ attempt_id: "a-submitted", question_id: link.question.id, is_correct: false, score: 0 }))
            : [];
          return Promise.resolve({ data: rows, error: null }).then(resolve);
        },
      };
      return api;
    },
  };

  const payload = await buildRetestPayload(db, USER.id, "a-submitted");
  assert.ok(payload, "разбор сданной попытки строится");
  assert.equal(payload.questions.length, 2);
  const single = payload.questions.find((item) => item.id === "q-single");
  assert.equal(single.options[0].correct, true, "после сдачи эталон — часть разбора");
  assert.equal(single.options[1].correct, false);
  assert.equal(single.answer, "Альфа", "эталон варианта доступен в разборе");
});

test("GET /tests/retest по незавершённой попытке — 409, а не снимок с эталоном", async () => {
  const liveId = "a1000000-0000-4000-8000-000000000001";
  const state = makeDb({
    tests: { rows: [] },
    test_questions: { rows: [] },
    test_attempts: {
      rows: [{
        id: liveId,
        test_id: TEST_ID,
        user_id: USER.id,
        status: "in_progress",
        question_snapshot: LINKS.map((link) => link.question),
        tests: { id: TEST_ID, title: "Биохимия: контрольная", subjects: { name: "Биохимия" } },
      }],
    },
  });
  globalThis.__MBH_ANSWER_FLAGS__ = state;
  const { default: tests } = await import("../src/routes/tests.ts");
  const app = new Hono();
  app.route("/api/v1/tests", tests);

  const response = await app.request(`/api/v1/tests/retest?attempt=${liveId}`, {}, {});
  const body = await response.json();
  assert.equal(response.status, 409, JSON.stringify(body));
  assert.equal(body.error?.code, "ATTEMPT_NOT_FINISHED");
  assert.equal(correctFlagPaths(body).length, 0, "в ответе нет ни одного флага correct");
});
