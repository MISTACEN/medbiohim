/**
 * B-109 / pack-296: вопрос без эталона (`answer_status` из NO_ANSWER_STATUSES —
 * `missing`, `self_check`) не «слабый» в ретесте и не входит в знаменатель
 * «ошибок N из total» в разборе попытки.
 *
 * Тест поднимает настоящий Hono-роутер с фейковым Supabase и подменённым
 * requireAuth, т.е. проверяет поведение роутов (`/tests/retest`,
 * `/tests/attempts/:id/review`), а не подстроки исходников.
 *
 * Фикстура повторяет прод-раскладку: в снимке попытки `answer_status` нет
 * (его не кладёт `medbiohim_start_test_attempt`), поэтому статус читается из
 * таблицы `questions`; запасной путь — поле `answer_status` снимка, если
 * таблица недоступна.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.com" };
const TEST_ID = "d1000000-0000-4000-8000-000000000001";
const ATTEMPT_ID = "a1000000-0000-4000-8000-000000000001";

const Q_WRONG = "b1000000-0000-4000-8000-000000000001"; // known, ответ неверный
const Q_SELF = "b1000000-0000-4000-8000-000000000002"; // self_check, эталона нет
const Q_RIGHT = "b1000000-0000-4000-8000-000000000003"; // known, ответ верный
const Q_MISS = "b1000000-0000-4000-8000-000000000004"; // missing, эталона нет

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_SELFCHECK_RETEST__;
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
    const inFilters = [];
    const nots = [];
    const orders = [];
    let limit = null;
    let from = null;
    let to = null;
    let single = false;
    let head = false;

    const builder = {
      select(_columns, options = {}) {
        if (options.head) head = true;
        return builder;
      },
      eq(column, value) { equals[column] = String(value); return builder; },
      in(column, values) { inFilters.push({ column, values: (values || []).map(String) }); return builder; },
      not(column, operator, value) { nots.push([column, operator, value]); return builder; },
      // pack-325 (ARCH-GUARDS): фильтр по вложенному ресурсу (`question.is_published`,
      // `question.archived_at is null`) — обычный PostgREST-фильтр по алиасу;
      // `is null` сверяем строкой "null", как устроен `eq` выше.
      is(column, value) { equals[column] = value === null ? "null" : String(value); return builder; },
      order(column, options = {}) { orders.push([column, options]); return builder; },
      limit(value) { limit = value; return builder; },
      range(start, end) { from = start; to = end; return builder; },
      maybeSingle() { single = true; return builder; },
      then(resolve, reject) { return execute().then(resolve, reject); },
    };

    function rowsMatching() {
      const cfg = tables[name] || { rows: [] };
      let rows = (cfg.rows || []).filter((row) => {
        for (const [column, value] of Object.entries(equals)) {
          const actual = at(row, column);
          if (actual === undefined || String(actual) !== value) return false;
        }
        for (const filter of inFilters) {
          if (!filter.values.some((value) => String(at(row, filter.column)) === value)) return false;
        }
        for (const [column, operator] of nots) {
          const actual = at(row, column);
          if (operator === "is" && (actual === null || actual === undefined)) return false;
        }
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
      if (single) return { data: rows[0] ?? null, count: null, error: null };
      const start = from ?? 0;
      const end = to ?? (limit != null ? start + limit - 1 : rows.length - 1);
      return { data: rows.slice(start, end + 1), count: null, error: null };
    }

    return builder;
  };

  state.db = { from: table };
  return state;
}

/* ------------------------------- фикстуры -------------------------------- */

const mcqOptions = [
  { label: "Альфа", correct: false },
  { label: "Бета", correct: true },
];

/** Снимок попытки: у вопросов нет `answer_status` — как в проде. */
function snapshot() {
  return [
    { id: Q_WRONG, type: "mcq", text: "Оцениваемый вопрос", answer: "Верный ответ: Б", options: mcqOptions },
    { id: Q_SELF, type: "open", text: "Вопрос-самопроверка", answer: "", options: [] },
    { id: Q_RIGHT, type: "mcq", text: "Верный вопрос", answer: "Верный ответ: Б", options: mcqOptions },
    { id: Q_MISS, type: "missing-check", text: "Вопрос без эталона (дефект данных)", answer: "", options: [] },
  ];
}

/** Строки `test_questions` с вложенным вопросом: колонки `answer_status` тут нет. */
function links() {
  return snapshot().map((question, index) => ({
    test_id: TEST_ID,
    order_index: index,
    question: {
      id: question.id,
      subject_id: null,
      module_id: null,
      topic_id: null,
      type: question.type,
      text: question.text,
      answer: question.answer,
      options: question.options,
      explanation: null,
      media: null,
      difficulty: null,
      is_published: true,
      archived_at: null,
      topic: null,
    },
  }));
}

const STATUS_ROWS = [
  { id: Q_WRONG, answer_status: "known" },
  { id: Q_SELF, answer_status: "self_check" },
  { id: Q_RIGHT, answer_status: "known" },
  { id: Q_MISS, answer_status: "missing" },
];

const ATTEMPT_ROW = {
  id: ATTEMPT_ID,
  test_id: TEST_ID,
  user_id: USER.id,
  status: "submitted",
  score: 1,
  max_score: 2,
  percent: 50,
  started_at: "2026-12-23T10:00:00.000Z",
  finished_at: "2026-12-23T10:20:00.000Z",
  parent_attempt_id: null,
  attempt_kind: "regular",
  question_snapshot: snapshot(),
  tests: {
    id: TEST_ID,
    title: "Физическая химия · Самопроверка 1",
    subject_id: null,
    subjects: { name: "Физическая химия", slug: "physical-chemistry" },
  },
};

const ANSWER_ROWS = [
  { attempt_id: ATTEMPT_ID, question_id: Q_WRONG, answer_text: "А", is_correct: false, score: 0, grading_feedback: null },
  { attempt_id: ATTEMPT_ID, question_id: Q_RIGHT, answer_text: "Б", is_correct: true, score: 1, grading_feedback: null },
  { attempt_id: ATTEMPT_ID, question_id: Q_SELF, answer_text: "своими словами", is_correct: null, score: null, grading_feedback: null },
];

function stateWith(overrides = {}) {
  const tables = {
    test_attempts: { rows: [ATTEMPT_ROW] },
    test_questions: { rows: links() },
    test_answers: { rows: ANSWER_ROWS },
    test_preparation_results: { rows: [] },
    questions: { rows: STATUS_ROWS },
    ...overrides,
  };
  return makeDb(tables);
}

async function get(state, path) {
  globalThis.__MBH_SELFCHECK_RETEST__ = state;
  const { default: tests } = await import("../src/routes/tests.ts");
  const app = new Hono();
  app.route("/api/v1/tests", tests);
  const response = await app.request(`/api/v1/tests${path}`, {}, {});
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return body.data;
}

/* --------------------------------- тесты --------------------------------- */

test("ретест: self_check не попадает в слабые и не входит в total «до»", async () => {
  const state = stateWith();
  const data = await get(state, `/retest?attempt=${ATTEMPT_ID}`);

  // Оцениваемых вопросов два (known-неверный и known-верный), а не четыре:
  // self_check и missing из знаменателя и из «слабых» исключены.
  assert.deepEqual(data.before, { correct: 1, total: 2 });
  assert.deepEqual(data.questions.map((question) => question.id), [Q_WRONG]);
  assert.equal(data.questions.length, 1, "self_check/missing не попадают в повтор");
  assert.equal(data.questions[0].number, 1, "номер — позиция в исходном снимке");
});

test("ретест: known-вопрос с неверным ответом остаётся слабым, верный — нет", async () => {
  const state = stateWith();
  const data = await get(state, `/retest?attempt=${ATTEMPT_ID}`);

  const weakIds = data.questions.map((question) => question.id);
  assert.ok(weakIds.includes(Q_WRONG), "known с неверным ответом — слабый");
  assert.ok(!weakIds.includes(Q_RIGHT), "known с верным ответом — не слабый");
  assert.ok(!weakIds.includes(Q_SELF), "self_check — не слабый");
  assert.ok(!weakIds.includes(Q_MISS), "missing — не слабый");
});

test("ретест: статус без эталона берётся из снимка, если таблица questions недоступна", async () => {
  const snapshotWithStatus = snapshot()
    .filter((question) => question.id !== Q_MISS)
    .map((question) => ({
      ...question,
      answer_status: question.id === Q_SELF ? "self_check" : "known",
    }));
  const state = stateWith({
    questions: { error: { message: "relation questions недоступна" } },
    test_attempts: { rows: [{ ...ATTEMPT_ROW, question_snapshot: snapshotWithStatus }] },
  });
  const data = await get(state, `/retest?attempt=${ATTEMPT_ID}`);

  assert.deepEqual(data.before, { correct: 1, total: 2 });
  assert.deepEqual(data.questions.map((question) => question.id), [Q_WRONG]);
});

test("разбор: total считает только вопросы с эталоном, вопросы без эталона остаются в списке", async () => {
  const state = stateWith();
  const data = await get(state, `/attempts/${ATTEMPT_ID}/review`);

  assert.equal(data.total, 2, "в знаменателе «ошибок N из total» — только оцениваемые");
  assert.equal(data.wrong, 1, "wrong — known-вопрос с неверным ответом");
  assert.equal(data.questions.length, 4, "в списке ответов остаются все вопросы снимка");
  const ids = data.questions.map((question) => question.id);
  assert.ok(ids.includes(Q_SELF), "вопрос-самопроверка остаётся в разборе");
  assert.ok(ids.includes(Q_MISS), "вопрос без эталона остаётся в разборе");
});

test("разбор: self_check не попадает в счётчик ошибок, даже если ответ на него не зачтён", async () => {
  const state = stateWith({
    test_answers: {
      rows: ANSWER_ROWS.map((row) =>
        row.question_id === Q_SELF ? { ...row, is_correct: false, score: 0 } : row),
    },
  });
  const data = await get(state, `/attempts/${ATTEMPT_ID}/review`);

  assert.equal(data.wrong, 1, "в wrong только оцениваемый неверный ответ");
  assert.equal(data.total, 2);
});
