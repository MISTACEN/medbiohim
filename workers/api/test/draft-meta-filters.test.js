/**
 * pack-349: метаданные чтения не видят черновой вопрос.
 *
 * Три чтения по id брали строку `questions` без `is_published = true` и отдавали
 * метаданные черновика (текст/эталон не читались, вердикт аудита NEEDS-CODE):
 *  - lib/question-media.ts — черновик подставлял своё медиа в вопрос из снимка;
 *  - lib/topic-stats.ts — черновик сдвигал счёт темы (test_answers и
 *    user_question_states);
 *  - routes/me-next-step.ts — черновик попадал в «провалы по темам».
 *
 * Тесты поведенческие: фейковая база с eq/in/is/not и счётчиком head, настоящие
 * модули lib/question-media.ts, lib/topic-stats.ts, routes/me-next-step.ts;
 * для маршрута подменены только middleware/auth и lib/supabase.
 *
 * Run: node --test test/draft-meta-filters.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_DRAFT_META__;
  c.set("user", state.user);
  c.set("supabase", state.userDb);
  c.set("accessToken", "fake-access-token");
  await next();
}
export async function optionalAuth(c, next) { await requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_DRAFT_META__.serviceDb; }
export function createUserClient() { return globalThis.__MBH_DRAFT_META__.userDb; }
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() { return null; }
export async function verifyBearerUser() { return null; }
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

const LIVE = "11111111-1111-4111-8111-111111111111";
const DRAFT = "22222222-2222-4222-8222-222222222222";
const ARCHIVED = "33333333-3333-4333-8333-333333333333";
const T1 = "44444444-4444-4444-8444-444444444444";
const T2 = "55555555-5555-4555-8555-555555555555";
const S1 = "66666666-6666-4666-8666-666666666666";
const USER_ID = "77777777-7777-4777-8777-777777777777";
const ARCHIVED_AT = "2026-11-01T00:00:00.000Z";

/**
 * Фейковая база: PostgREST-семантика eq/in/is(null)/not, limit, order,
 * `{ count: "exact", head: true }` и `rpc`.
 */
function makeDb(tables, state, rpcResults = {}) {
  function from(table) {
    const query = { table, filters: [], limit: null, head: false };
    const rows = () => tables[table] || [];
    const matches = (row) => query.filters.every(({ op, column, value }) => {
      const got = row?.[column];
      if (op === "eq") return String(got) === String(value);
      if (op === "in") return value.map(String).includes(String(got));
      if (op === "is") return value === null ? got == null : String(got) === String(value);
      if (op === "not_is_null") return got != null;
      return true;
    });
    function run() {
      state.queries.push({
        table,
        head: query.head,
        filters: query.filters.map(({ op, column, value }) => `${column} ${op} ${JSON.stringify(value)}`),
      });
      let out = rows().filter(matches);
      if (typeof query.limit === "number") out = out.slice(0, query.limit);
      if (query.head) return { data: null, error: null, count: out.length };
      return { data: out, error: null, count: out.length };
    }
    const api = {
      select(_columns, options) { query.head = Boolean(options?.head); return api; },
      eq(column, value) { query.filters.push({ op: "eq", column, value }); return api; },
      in(column, value) { query.filters.push({ op: "in", column, value }); return api; },
      is(column, value) { query.filters.push({ op: "is", column, value }); return api; },
      not(column, op, value) {
        if (op === "is" && value === null) query.filters.push({ op: "not_is_null", column, value });
        return api;
      },
      order() { return api; },
      limit(value) { query.limit = value; return api; },
      maybeSingle() {
        const result = run();
        return Promise.resolve({ data: (result.data || [])[0] ?? null, error: result.error });
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve(run()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return {
    from,
    async rpc(name) {
      state.queries.push({ table: `rpc:${name}`, head: false, filters: [] });
      return { data: rpcResults[name] ?? [], error: null };
    },
  };
}

// ---------------------------------------------------------------- question-media

test("question-media: медиа чернового и архивного вопроса не подставляется, живой — как раньше", async () => {
  const { attachQuestionMedia } = await import("../src/lib/question-media.ts");
  const state = { queries: [] };
  const db = makeDb({
    questions: [
      { id: LIVE, media: [{ url: "live.png" }], is_published: true, archived_at: null },
      { id: DRAFT, media: [{ url: "draft.png" }], is_published: false, archived_at: null },
      { id: ARCHIVED, media: [{ url: "arch.png" }], is_published: true, archived_at: ARCHIVED_AT },
    ],
  }, state);

  const questions = [{ id: LIVE }, { id: DRAFT }, { id: ARCHIVED }];
  await attachQuestionMedia(db, questions, db);

  assert.deepEqual(questions[0].media, [{ url: "live.png" }], "живой вопрос получает своё медиа");
  assert.equal("media" in questions[1], false, "черновик не подставляет медиа в вопрос из снимка");
  assert.equal("media" in questions[2], false, "архивный вопрос не подставляет медиа");
});

test("question-media: пустой список и живой вопрос без рисунков — без ошибок", async () => {
  const { attachQuestionMedia } = await import("../src/lib/question-media.ts");
  const state = { queries: [] };
  const db = makeDb({
    questions: [{ id: LIVE, media: [], is_published: true, archived_at: null }],
  }, state);

  await attachQuestionMedia(db, [], db);
  assert.equal(state.queries.length, 0, "на пустом списке запрос не делается");

  const questions = [{ id: LIVE }];
  await attachQuestionMedia(db, questions, db);
  assert.equal("media" in questions[0], false, "пустой массив не подставляется");
});

// ------------------------------------------------------------------ topic-stats

test("topic-stats: черновой ответ из test_answers не попадает в счёт темы", async () => {
  const { loadTopicStats } = await import("../src/lib/topic-stats.ts");
  const state = { queries: [] };
  const db = makeDb({
    test_attempts: [{ id: "att-1", user_id: USER_ID, finished_at: "2026-12-14T10:00:00Z" }],
    test_answers: [
      { attempt_id: "att-1", question_id: LIVE, is_correct: false },
      { attempt_id: "att-1", question_id: DRAFT, is_correct: false },
    ],
    user_question_states: [],
    questions: [
      { id: LIVE, topic_id: T1, is_published: true },
      { id: DRAFT, topic_id: T2, is_published: false },
    ],
    topics: [{ id: T1, title: "Кровь" }, { id: T2, title: "Дыхание" }],
  }, state);

  const stats = await loadTopicStats(db, USER_ID);
  assert.deepEqual(stats, [{ topicId: T1, title: "Кровь", total: 1, wrong: 1 }], "тема черновика не появилась");
});

test("topic-stats: черновой вопрос из user_question_states не попадает в счёт темы", async () => {
  const { loadTopicStats } = await import("../src/lib/topic-stats.ts");
  const state = { queries: [] };
  const db = makeDb({
    test_attempts: [],
    test_answers: [],
    user_question_states: [
      { user_id: USER_ID, question_id: LIVE, status: "wrong" },
      { user_id: USER_ID, question_id: DRAFT, status: "completed" },
    ],
    questions: [
      { id: LIVE, topic_id: T1, is_published: true },
      { id: DRAFT, topic_id: T2, is_published: false },
    ],
    topics: [{ id: T1, title: "Кровь" }, { id: T2, title: "Дыхание" }],
  }, state);

  const stats = await loadTopicStats(db, USER_ID);
  assert.deepEqual(stats, [{ topicId: T1, title: "Кровь", total: 1, wrong: 1 }], "тема черновика не появилась");
});

test("topic-stats: пустые ответы дают пустой список, как раньше", async () => {
  const { loadTopicStats } = await import("../src/lib/topic-stats.ts");
  const state = { queries: [] };
  const db = makeDb({ test_attempts: [], test_answers: [], user_question_states: [], questions: [], topics: [] }, state);
  assert.deepEqual(await loadTopicStats(db, USER_ID), []);
});

// ----------------------------------------------------------------- me-next-step

function setupNextStep() {
  const tables = {
    users: [{ id: USER_ID, course_number: 1, semester: 1, daily_target: 12 }],
    subjects: [{ id: S1, slug: "bioch", name: "Биохимия", course_number: 1, semester: 1, is_active: true }],
    modules: [{ id: "mod-1", subject_id: S1, is_published: true }],
    topics: [
      { id: T1, title: "Кровь", module_id: "mod-1" },
      { id: T2, title: "Дыхание", module_id: "mod-1" },
    ],
    // Пять живых вопросов в теме T1 и два черновика в теме T2 того же предмета.
    questions: [
      ...[1, 2, 3, 4, 5].map((n) => ({
        id: `00000000-0000-4000-8000-00000000000${n}`,
        topic_id: T1,
        subject_id: S1,
        is_published: true,
        archived_at: null,
      })),
      ...[6, 7].map((n) => ({
        id: `00000000-0000-4000-8000-00000000000${n}`,
        topic_id: T2,
        subject_id: S1,
        is_published: false,
        archived_at: null,
      })),
    ],
    user_question_states: [
      ...[1, 2, 3, 4, 5].map((n) => ({
        user_id: USER_ID,
        question_id: `00000000-0000-4000-8000-00000000000${n}`,
        status: "wrong",
      })),
      ...[6, 7].map((n) => ({
        user_id: USER_ID,
        question_id: `00000000-0000-4000-8000-00000000000${n}`,
        status: "wrong",
      })),
    ],
  };
  const state = {
    queries: [],
    user: { id: USER_ID, email: "student@example.test" },
    userDb: null,
    serviceDb: null,
  };
  const rpcResults = {
    me_today: [{ answered_today: 0, correct_today: 0, xp_today: 0, xp_total: 0 }],
    me_streak: [{ current_streak: 0, best_streak: 0 }],
    questions_topic_closed_counts: [{ topic_id: T1, closed: 10 }, { topic_id: T2, closed: 4 }],
  };
  state.userDb = makeDb(tables, state, rpcResults);
  state.serviceDb = makeDb(tables, state, rpcResults);
  globalThis.__MBH_DRAFT_META__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: nextStep } = await import("../src/routes/me-next-step.ts");
    const app = new Hono();
    app.route("/", nextStep);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path) {
  const app = await compose();
  const response = await app.request(path, { method: "GET", headers: { authorization: "Bearer student-token" } }, {});
  const text = await response.text();
  let parsed = null;
  if (text) {
    try { parsed = JSON.parse(text); } catch { parsed = text; }
  }
  return { status: response.status, body: parsed, text };
}

test("me-next-step: черновой вопрос не попадает в «провалы по темам»", async () => {
  setupNextStep();
  const result = await request("/next-step");
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  const data = result.body.data;
  assert.equal(data.kind, "marathon", "провалов достаточно для марафона");
  assert.deepEqual(
    data.topics.map((topic) => topic.id),
    [T1],
    "тема T2 состоит только из черновиков и в провалы не попадает",
  );
  assert.equal(data.topics[0].wrong, 5, "считаются только живые вопросы");
  assert.equal(result.text.includes(T2), false, "черновая тема не ушла в ответ");
});
