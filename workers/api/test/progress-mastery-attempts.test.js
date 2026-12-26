/**
 * wave57-G: /progress/mastery больше не читает test_attempts дважды.
 *
 * mastery-source.loadMastery принимает уже загруженные `attempts`, а маршрут
 * передаёт их. Набор попыток для mastery должен остаться прежним: фильтр по
 * предмету (`tests.subject_id`) и дефолтный лимит 60, а не 30 последних без
 * фильтра, которые маршрут читает только для выбора предмета.
 *
 * Настоящие loadMastery/маршрут, фейковая БД с eq/in/is/gt/order/limit/
 * maybeSingle и подменённым requireAuth.
 *
 * Run: node --test test/progress-mastery-attempts.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const SUBJ_1 = "22222222-2222-4222-8222-222222222221";
const SUBJ_2 = "22222222-2222-4222-8222-222222222222";
const TOPIC_1 = "66666666-6666-4666-8666-666666666661";
const TOPIC_2 = "66666666-6666-4666-8666-666666666662";
const Q1 = "c1000000-0000-4000-8000-000000000001";
const Q2 = "c1000000-0000-4000-8000-000000000002";
const Q3 = "c1000000-0000-4000-8000-000000000003";
const A_FULL = "a1000000-0000-4000-8000-000000000001";
const A_DRILL = "a1000000-0000-4000-8000-000000000002";
const B_DRILL = "a1000000-0000-4000-8000-000000000003";
const NOW = "2026-12-20T10:00:00.000Z";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_MASTERY_ATTEMPTS__;
  c.set("user", state.user);
  c.set("supabase", state.db);
  c.set("accessToken", "fake-access-token");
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
        /* обычный резолвер попробует сам */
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

const at = (row, path) => path.split(".").reduce((acc, key) => (acc == null ? acc : acc[key]), row);

/** Фейковая БД: PostgREST-фильтры eq/in/is/gt, order (desc), limit, maybeSingle. */
function makeDb(tables) {
  const calls = [];
  const from = (name) => {
    const filters = [];
    const orders = [];
    let limit = null;
    let columns = "*";
    let single = false;
    const builder = {
      select(value) { columns = String(value || "*"); return builder; },
      eq(column, value) { filters.push({ op: "eq", column, value }); return builder; },
      in(column, value) { filters.push({ op: "in", column, value }); return builder; },
      is(column, value) { filters.push({ op: "is", column, value }); return builder; },
      gt(column, value) { filters.push({ op: "gt", column, value }); return builder; },
      order(column, options = {}) { orders.push({ column, ascending: options?.ascending !== false }); return builder; },
      limit(value) { limit = value; return builder; },
      maybeSingle() { single = true; return builder; },
      then(resolve, reject) { return Promise.resolve(run()).then(resolve, reject); },
    };
    function run() {
      calls.push({
        table: name,
        columns,
        limit,
        filters: filters.map(({ op, column, value }) => `${column} ${op} ${JSON.stringify(value)}`),
      });
      let rows = (tables[name] || []).filter((row) => filters.every(({ op, column, value }) => {
        const got = at(row, column);
        if (op === "eq") return got != null && String(got) === String(value);
        if (op === "in") return value.map(String).includes(String(got));
        if (op === "is") return value === null ? got == null : String(got) === String(value);
        if (op === "gt") return Number(got) > Number(value);
        return true;
      }));
      for (const { column, ascending } of orders) {
        rows = [...rows].sort((a, b) => {
          const av = String(at(a, column) ?? "");
          const bv = String(at(b, column) ?? "");
          const cmp = av < bv ? -1 : av > bv ? 1 : 0;
          return ascending ? cmp : -cmp;
        });
      }
      if (typeof limit === "number") rows = rows.slice(0, limit);
      return single ? { data: rows[0] ?? null, error: null } : { data: rows, error: null, count: rows.length };
    }
    return builder;
  };
  return { db: { from }, calls };
}

const attemptRow = (id, {
  subject = SUBJ_1,
  title = "Отработка · вопрос",
  topic = "t-1",
  finished,
  questions = [Q1],
  percent = 50,
} = {}) => ({
  id,
  user_id: USER_ID,
  test_id: `test-${id}`,
  status: "submitted",
  percent,
  max_score: 3,
  started_at: finished,
  finished_at: finished,
  question_snapshot: questions.map((q) => ({ id: q })),
  tests: { title, subject_id: subject, topic_id: topic },
});

function baseTables() {
  return {
    subjects: [
      { id: SUBJ_1, slug: "fiziologiya", name: "Физиология" },
      { id: SUBJ_2, slug: "biohimiya", name: "Биохимия" },
    ],
    test_attempts: [
      attemptRow(A_FULL, {
        title: "Полный тест · Физиология крови",
        topic: null,
        finished: "2026-12-10T10:00:00.000Z",
        questions: [Q1, Q2],
      }),
      attemptRow(A_DRILL, { finished: "2026-12-12T10:00:00.000Z", questions: [Q1] }),
    ],
    test_answers: [
      { attempt_id: A_FULL, question_id: Q1, is_correct: true, graded_at: "2026-12-10T10:01:00.000Z" },
      { attempt_id: A_FULL, question_id: Q2, is_correct: false, graded_at: "2026-12-10T10:02:00.000Z" },
      { attempt_id: A_DRILL, question_id: Q1, is_correct: true, graded_at: "2026-12-12T10:01:00.000Z" },
    ],
    questions: [
      { id: Q1, topic_id: TOPIC_1, subject_id: SUBJ_1, text: "Вопрос 1", type: "single", is_published: true, archived_at: null },
      { id: Q2, topic_id: TOPIC_1, subject_id: SUBJ_1, text: "Вопрос 2", type: "single", is_published: true, archived_at: null },
    ],
    topics: [{ id: TOPIC_1, title: "Кровь" }],
  };
}

async function callRoute(db, query = "") {
  globalThis.__MBH_MASTERY_ATTEMPTS__ = { db, user: { id: USER_ID, email: "student@example.test" } };
  const { default: progressMastery } = await import("../src/routes/progress-mastery.ts");
  const app = new Hono();
  app.route("/progress", progressMastery);
  const response = await app.request(`/progress/mastery${query}`, {}, {});
  const text = await response.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { response, body, text };
}

test("loadMastery: с options.attempts не читает test_attempts повторно", async () => {
  const { loadMastery, loadAttempts } = await import("../src/lib/mastery-source.ts");
  const tables = baseTables();

  const own = makeDb(tables);
  const ownSnapshot = await loadMastery(own.db, USER_ID, { now: NOW, limit: 50 });
  assert.equal(own.calls.filter((call) => call.table === "test_attempts").length, 1);

  const passed = makeDb(tables);
  const attempts = await loadAttempts(passed.db, USER_ID, {});
  assert.equal(attempts.length, 2);
  const before = passed.calls.length;
  const passedSnapshot = await loadMastery(passed.db, USER_ID, { now: NOW, limit: 50, attempts });
  assert.equal(
    passed.calls.slice(before).filter((call) => call.table === "test_attempts").length,
    0,
    "test_attempts повторно не читается",
  );
  assert.deepEqual(passedSnapshot, ownSnapshot, "снимок совпадает с обычным путём");
});

test("loadAttempts: дефолт 60 (не 30), attemptsLimit=30 режет, subjectId фильтрует на сервере", async () => {
  const { loadAttempts } = await import("../src/lib/mastery-source.ts");
  const rows = [];
  for (let i = 0; i < 45; i += 1) {
    rows.push(attemptRow(`s1-${i}`, { subject: SUBJ_1, finished: `2026-11-01T10:${String(i).padStart(2, "0")}:00.000Z` }));
  }
  for (let i = 0; i < 20; i += 1) {
    rows.push(attemptRow(`s2-${i}`, { subject: SUBJ_2, finished: `2026-10-01T10:${String(i).padStart(2, "0")}:00.000Z` }));
  }
  const fake = makeDb({ test_attempts: rows });

  assert.equal((await loadAttempts(fake.db, USER_ID, {})).length, 60, "дефолтный лимит — 60");
  assert.equal((await loadAttempts(fake.db, USER_ID, { attemptsLimit: 30 })).length, 30);
  const bySubject = await loadAttempts(fake.db, USER_ID, { subjectId: SUBJ_1 });
  assert.equal(bySubject.length, 45, "фильтр по предмету отсекает чужие попытки");
  assert.ok(bySubject.every((attempt) => attempt.subject_id === SUBJ_1));
  const filteredCall = fake.calls.filter((call) => call.table === "test_attempts").at(-1);
  assert.ok(filteredCall.filters.includes(`tests.subject_id eq ${JSON.stringify(SUBJ_1)}`));
  assert.equal(filteredCall.limit, 60);
});

test("GET /progress/mastery без subject: <30 попыток — один запрос, mastery только по выбранному предмету", async () => {
  const tables = baseTables();
  tables.test_attempts.push(attemptRow(B_DRILL, {
    subject: SUBJ_2,
    topic: "t-2",
    finished: "2026-12-13T10:00:00.000Z",
    questions: [Q3],
  }));
  tables.test_answers.push({
    attempt_id: B_DRILL,
    question_id: Q3,
    is_correct: false,
    graded_at: "2026-12-13T10:01:00.000Z",
  });
  tables.questions.push({
    id: Q3, topic_id: TOPIC_2, subject_id: SUBJ_2, text: "Вопрос 3", type: "single", is_published: true, archived_at: null,
  });
  tables.topics.push({ id: TOPIC_2, title: "Обмен веществ" });
  const fake = makeDb(tables);

  const { response, body } = await callRoute(fake.db);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.ok, true);

  const attemptCalls = fake.calls.filter((call) => call.table === "test_attempts");
  assert.equal(attemptCalls.length, 1, "меньше 30 попыток — test_attempts читается один раз");
  assert.equal(attemptCalls[0].limit, 30);
  assert.equal(attemptCalls[0].filters.some((filter) => filter.startsWith("tests.subject_id")), false);

  assert.equal(body.data.subject?.id, SUBJ_1, "предмет выбран по полному тесту");
  assert.equal(body.data.source_attempt_id, A_FULL);
  assert.equal(body.data.summary.attempts_considered, 2, "в mastery только попытки предмета, без B_DRILL");
  const answersCall = fake.calls.find((call) => call.table === "test_answers");
  const answersFilter = answersCall.filters.find((filter) => filter.startsWith("attempt_id in "));
  assert.ok(answersFilter, `чтение ответов по попыткам было: ${JSON.stringify(answersCall.filters)}`);
  assert.ok(answersFilter.includes(A_FULL) && answersFilter.includes(A_DRILL), "ответы только по попыткам предмета");
  assert.equal(answersFilter.includes(B_DRILL), false, "B_DRILL чужого предмета в test_answers не попал");
  const queueIds = body.data.queue.map((item) => item.question_id);
  assert.deepEqual(queueIds, [Q2], "вопрос чужого предмета в очередь не попал");
});

test("GET /progress/mastery без subject: 40 попыток — mastery берёт фильтрованные 60 (40), а не 30", async () => {
  const rows = [];
  for (let i = 0; i < 40; i += 1) {
    const finished = new Date(Date.UTC(2026, 11, 20, 10, 0, 0) - i * 3_600_000).toISOString();
    rows.push(attemptRow(`a-${i}`, {
      subject: SUBJ_1,
      title: i === 5 ? "Полный тест · Физиология крови" : "Отработка · вопрос",
      topic: i === 5 ? null : "t-1",
      finished,
      questions: [Q1],
    }));
  }
  const tables = {
    subjects: [{ id: SUBJ_1, slug: "fiziologiya", name: "Физиология" }],
    test_attempts: rows,
    test_answers: [],
    questions: [{ id: Q1, topic_id: TOPIC_1, subject_id: SUBJ_1, text: "Вопрос 1", type: "single", is_published: true, archived_at: null }],
    topics: [{ id: TOPIC_1, title: "Кровь" }],
  };
  const fake = makeDb(tables);

  const { response, body } = await callRoute(fake.db);
  assert.equal(response.status, 200, JSON.stringify(body));

  const attemptCalls = fake.calls.filter((call) => call.table === "test_attempts");
  assert.equal(attemptCalls.length, 2, "лимит 30 исчерпан — нужен добор фильтрованных 60");
  assert.equal(attemptCalls[0].limit, 30);
  assert.equal(attemptCalls[0].filters.some((filter) => filter.startsWith("tests.subject_id")), false);
  assert.equal(attemptCalls[1].limit, 60);
  assert.ok(attemptCalls[1].filters.includes(`tests.subject_id eq ${JSON.stringify(SUBJ_1)}`));

  assert.equal(body.data.subject?.id, SUBJ_1);
  assert.equal(body.data.source_attempt_id, "a-5");
  assert.equal(body.data.summary.attempts_considered, 40, "набор mastery — как раньше (60 фильтрованных), не 30");
});

test("GET /progress/mastery?subject=...: одно чтение test_attempts с фильтром по предмету", async () => {
  const tables = baseTables();
  tables.test_attempts.push(attemptRow("b-full", {
    subject: SUBJ_2,
    title: "Полный тест · Биохимия",
    topic: null,
    finished: "2026-12-15T10:00:00.000Z",
    questions: [Q3],
  }));
  const fake = makeDb(tables);

  const { response, body } = await callRoute(fake.db, "?subject=fiziologiya");
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.data.subject?.id, SUBJ_1);
  assert.equal(body.data.source_attempt_id, A_FULL, "чужой полный тест не выбран");

  const attemptCalls = fake.calls.filter((call) => call.table === "test_attempts");
  assert.equal(attemptCalls.length, 1, "явный subject — одно чтение попыток");
  assert.equal(attemptCalls[0].limit, 60);
  assert.ok(attemptCalls[0].filters.includes(`tests.subject_id eq ${JSON.stringify(SUBJ_1)}`));
  assert.equal(body.data.summary.attempts_considered, 2);
});
