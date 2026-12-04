/**
 * Проверочный прогон (`/tests/retest`): «до/после» по слабым вопросам.
 *
 * Тест поднимает настоящий Hono-роутер с фейковым Supabase и подменённым
 * requireAuth, поэтому проверяет статусы и форму ответа, а не текст исходника.
 * RLS-контракт: фильтр `user_id` обязателен, чужая попытка = 404.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const SOURCE = "a1000000-0000-4000-8000-000000000001";
const CLEAN = "a1000000-0000-4000-8000-000000000002";
const RETEST = "c1000000-0000-4000-8000-000000000001";
const CREATED = "c1000000-0000-4000-8000-000000000002";

const qid = (n) => `b1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_RETEST__;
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

function snapshot(count = 12) {
  return Array.from({ length: count }, (_, index) => ({
    id: qid(index + 1),
    type: "mcq",
    text: `Вопрос ${index + 1}`,
    answer: "Верный ответ: Б",
    options: [
      { label: "Первый", correct: false },
      { label: "Второй", correct: true },
    ],
  }));
}

function attempt(id, { userId = USER, correct = [], parent = null, status = "submitted", answers = [] } = {}) {
  return {
    id,
    user_id: userId,
    test_id: "d1000000-0000-4000-8000-000000000001",
    status,
    score: correct.length,
    max_score: 12,
    percent: Math.round((correct.length / 12) * 100),
    parent_attempt_id: parent,
    attempt_kind: parent ? "retest" : "regular",
    question_snapshot: snapshot(),
    tests: {
      id: "d1000000-0000-4000-8000-000000000001",
      title: "Биохимия: итоговый",
      subject_id: "e1000000-0000-4000-8000-000000000001",
      subjects: { name: "Биохимия", slug: "biochemistry" },
    },
    answers,
  };
}

function fakeDb(state) {
  const db = {
    from(name) {
      const filters = {};
      const api = {
        select() { return api; },
        eq(column, value) { filters[column] = String(value); return api; },
        order() { return api; },
        limit() { return api; },
        maybeSingle() {
          state.singleQueries.push({ table: name, filters: { ...filters } });
          if (name === "test_attempts") {
            if (filters.parent_attempt_id) {
              const child = state.attempts.find(
                (row) => row.parent_attempt_id === filters.parent_attempt_id && (!filters.user_id || row.user_id === filters.user_id),
              );
              return Promise.resolve({ data: child ?? null, error: null });
            }
            const row = state.attempts.find((entry) => entry.id === filters.id) ?? null;
            const ownerOk = row && (!filters.user_id || row.user_id === filters.user_id);
            return Promise.resolve({ data: ownerOk ? row : null, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        },
        then(resolve, reject) {
          state.listQueries.push({ table: name, filters: { ...filters } });
          if (name === "test_answers") {
            const answerRows = state.answers.filter((row) => row.attempt_id === filters.attempt_id);
            return Promise.resolve({ data: answerRows, error: null }).then(resolve, reject);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve, reject);
        },
      };
      return api;
    },
    rpc(name, args) {
      state.rpcCalls.push({ name, args });
      return Promise.resolve({ data: state.rpcResult, error: null });
    },
  };
  return db;
}

function makeState(overrides = {}) {
  const correctAnswers = [1, 2, 3].map((n) => ({ attempt_id: SOURCE, question_id: qid(n), is_correct: true, score: 1 }));
  const retestAnswers = [4, 5, 6, 7, 8, 9, 10, 11].map((n) => ({ attempt_id: RETEST, question_id: qid(n), is_correct: true, score: 1 }));
  retestAnswers.push({ attempt_id: RETEST, question_id: qid(12), is_correct: false, score: 0 });
  const state = {
    user: { id: USER, email: "student@example.com" },
    attempts: [
      attempt(SOURCE),
      attempt(CLEAN, { correct: Array.from({ length: 12 }, (_, index) => index + 1) }),
      attempt(RETEST, { parent: SOURCE, status: "submitted" }),
      attempt(CREATED, { parent: SOURCE, status: "in_progress" }),
    ],
    answers: [...correctAnswers, ...retestAnswers],
    rpcCalls: [],
    rpcResult: {
      ok: true,
      data: { attempt: { id: CREATED, test_id: "d1000000-0000-4000-8000-000000000001", status: "in_progress" }, resumed: false },
    },
    singleQueries: [],
    listQueries: [],
    ...overrides,
  };
  state.db = fakeDb(state);
  return state;
}

async function composeApp(state) {
  globalThis.__MBH_RETEST__ = state;
  const { default: tests } = await import("../src/routes/tests.ts");
  const app = new Hono();
  app.route("/api/v1/tests", tests);
  return app;
}

test("чужая попытка неотличима от несуществующей: 404 и фильтр user_id", async () => {
  const state = makeState();
  state.attempts[0].user_id = OTHER;
  const app = await composeApp(state);

  const response = await app.request(`/api/v1/tests/retest?attempt=${SOURCE}`, {}, {});
  assert.equal(response.status, 404);
  const body = await response.json();
  assert.equal(body.error?.code, "NOT_FOUND");

  const lookup = state.singleQueries.find((entry) => entry.filters.id === SOURCE);
  assert.ok(lookup, "попытка ищется по id");
  assert.equal(lookup.filters.user_id, USER, "RLS-контракт: запрос ограничен своим user_id");
});

test("нет ошибок — пустой список, «до» = «после» = total", async () => {
  const state = makeState();
  state.answers.push(...Array.from({ length: 12 }, (_, index) => ({ attempt_id: CLEAN, question_id: qid(index + 1), is_correct: true, score: 1 })));
  const app = await composeApp(state);

  const response = await app.request(`/api/v1/tests/retest?attempt=${CLEAN}`, {}, {});
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.deepEqual(data.questions, []);
  assert.deepEqual(data.before, { correct: 12, total: 12 });
  assert.equal(data.after, null);
  assert.equal(data.subject, "Биохимия");
});

test("слабые вопросы: 9 из 12 не зачтены, номера сохраняют исходный порядок", async () => {
  const state = makeState();
  const app = await composeApp(state);

  const response = await app.request(`/api/v1/tests/retest?attempt=${SOURCE}`, {}, {});
  assert.equal(response.status, 200);
  const { data } = await response.json();

  assert.deepEqual(data.before, { correct: 3, total: 12 });
  assert.equal(data.questions.length, 9);
  assert.deepEqual(data.questions.map((question) => question.number), [4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(data.questions[0].id, qid(4));
  assert.equal(data.questions[0].text, "Вопрос 4");
  assert.equal(data.questions[0].answer, "Второй");
  assert.deepEqual(data.questions[0].options.map((option) => option.label), ["Первый", "Второй"]);
});

test("сравнение: было 3 из 12 — стало 11 из 12 после восьми исправленных", async () => {
  const state = makeState();
  const app = await composeApp(state);

  const response = await app.request(`/api/v1/tests/retest?attempt=${SOURCE}`, {}, {});
  const { data } = await response.json();

  assert.deepEqual(data.before, { correct: 3, total: 12 });
  assert.deepEqual(data.after, { correct: 11, total: 12 });
  assert.equal(data.retest.fixed, 8);
  assert.equal(data.retest.still_wrong, 1);
  assert.equal(data.retest.attempt_id, RETEST);
});

test("по id повтора ответ строится от исходной попытки", async () => {
  const state = makeState();
  const app = await composeApp(state);

  const response = await app.request(`/api/v1/tests/retest?attempt=${RETEST}`, {}, {});
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.deepEqual(data.before, { correct: 3, total: 12 });
  assert.deepEqual(data.after, { correct: 11, total: 12 });
  assert.equal(data.questions.length, 9);
});

test("запуск повтора идёт через owner-checked RPC, без прямого insert", async () => {
  const state = makeState();
  const app = await composeApp(state);

  const response = await app.request(
    "/api/v1/tests/retest",
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ attempt_id: SOURCE }) },
    {},
  );
  assert.equal(response.status, 201);
  const { data } = await response.json();
  assert.equal(state.rpcCalls.length, 1);
  assert.equal(state.rpcCalls[0].name, "medbiohim_start_retest_attempt");
  assert.deepEqual(state.rpcCalls[0].args, { p_source_attempt_id: SOURCE });
  assert.equal(data.attempt.id, CREATED);
  assert.deepEqual(data.before, { correct: 3, total: 12 });
});

test("ошибка RPC NO_MISTAKES отдаётся клиенту как 422", async () => {
  const state = makeState({
    rpcResult: { ok: false, status: 422, code: "NO_MISTAKES", message: "В этой попытке нет слабых вопросов для повтора" },
  });
  const app = await composeApp(state);

  const response = await app.request(
    "/api/v1/tests/retest",
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ attempt_id: CLEAN }) },
    {},
  );
  assert.equal(response.status, 422);
  const body = await response.json();
  assert.equal(body.error?.code, "NO_MISTAKES");
});
