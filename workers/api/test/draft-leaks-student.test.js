/**
 * pack-346 (DRAFT-LEAK-STUDENT): черновой вопрос (is_published=false,
 * archived_at is null) не должен утекать студенту в трёх чтениях `questions`
 * по id, если вопрос был в снимке/ответах, а потом снят с публикации:
 *  - GET /tests/mistakes (routes/tests/mistakes.ts): текст черновика/архива
 *    в `items[].question_text` маскируется (запись журнала остаётся);
 *  - hydrateMatchingColumns (routes/tests/matching-payload.ts): варианты и
 *    `match_right` берутся только из опубликованной неархивной строки;
 *  - loadMastery (lib/mastery-source.ts): `queue[].prompt` черновика пуст,
 *    тема и числа мастерства считаются как раньше.
 *
 * Настоящие модули, фейковая БД с eq/in/is/gt и подменённым requireAuth.
 *
 * Run: node --test test/draft-leaks-student.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const SUBJECT_ID = "22222222-2222-4222-8222-222222222222";
const TOPIC_ID = "66666666-6666-4666-8666-666666666666";
const ATTEMPT_ID = "99999999-9999-4999-8999-999999999999";
const ARCHIVED_AT = "2026-11-01T00:00:00.000Z";

const LIVE_TEXT = "Живой вопрос про почки";
const DRAFT_TEXT = "Черновой вопрос про печень";
const ARCHIVED_TEXT = "Архивный вопрос про селезёнку";

const LIVE_MATCH_ID = "b3100000-0000-4000-8000-000000000001";
const DRAFT_MATCH_ID = "b3100000-0000-4000-8000-000000000002";
const ARCHIVED_MATCH_ID = "b3100000-0000-4000-8000-000000000003";

const LIVE_RIGHT = ["Правая живая 1", "Правая живая 2"];
const DRAFT_RIGHT = ["Черновая правая 1", "Черновая правая 2"];
const ARCHIVED_RIGHT = ["Архивная правая 1", "Архивная правая 2"];

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_DRAFT_LEAKS__;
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

/** Фейковая БД: PostgREST-фильтры eq/in/is/gt, limit, range, order (no-op). */
function makeDb(tables) {
  const calls = [];
  const from = (name) => {
    const filters = [];
    let limit = null;
    let range = null;
    let columns = "*";
    const builder = {
      select(value) { columns = String(value || "*"); return builder; },
      eq(column, value) { filters.push({ op: "eq", column, value }); return builder; },
      in(column, value) { filters.push({ op: "in", column, value }); return builder; },
      is(column, value) { filters.push({ op: "is", column, value }); return builder; },
      gt(column, value) { filters.push({ op: "gt", column, value }); return builder; },
      order() { return builder; },
      limit(value) { limit = value; return builder; },
      range(start, end) { range = [start, end]; return builder; },
      then(resolve, reject) { return Promise.resolve(run()).then(resolve, reject); },
    };
    function run() {
      calls.push({
        table: name,
        columns,
        filters: filters.map(({ op, column, value }) => `${column} ${op} ${JSON.stringify(value)}`),
      });
      let rows = (tables[name] || []).filter((row) => filters.every(({ op, column, value }) => {
        const got = at(row, column);
        if (op === "eq") return String(got) === String(value);
        if (op === "in") return value.map(String).includes(String(got));
        if (op === "is") return value === null ? got == null : String(got) === String(value);
        if (op === "gt") return Number(got) > Number(value);
        return true;
      }));
      if (typeof limit === "number") rows = rows.slice(0, limit);
      if (range) rows = rows.slice(range[0], range[1] + 1);
      return { data: rows, error: null, count: rows.length };
    }
    return builder;
  };
  return { db: { from }, calls };
}

// ---------------------------------------------------------------- mistakes --

function mistakesTables() {
  const attempt = {
    id: ATTEMPT_ID,
    user_id: USER_ID,
    test_id: "d1000000-0000-4000-8000-000000000001",
    started_at: "2026-12-01T09:00:00.000Z",
    finished_at: "2026-12-01T09:30:00.000Z",
    tests: {
      id: "d1000000-0000-4000-8000-000000000001",
      title: "Биохимия: контрольная",
      subject_id: SUBJECT_ID,
      subjects: { name: "Биохимия" },
    },
  };
  const answer = (id, questionId) => ({
    id,
    attempt_id: ATTEMPT_ID,
    question_id: questionId,
    answer_text: "неверный вариант",
    is_correct: false,
    score: 0,
    grading_status: "deterministic",
    graded_at: "2026-12-10T10:00:00.000Z",
    test_attempts: attempt,
  });
  return {
    test_answers: [
      answer("f1000000-0000-4000-8000-000000000001", "c1000000-0000-4000-8000-000000000001"),
      answer("f1000000-0000-4000-8000-000000000002", "c1000000-0000-4000-8000-000000000002"),
      answer("f1000000-0000-4000-8000-000000000003", "c1000000-0000-4000-8000-000000000003"),
    ],
    questions: [
      { id: "c1000000-0000-4000-8000-000000000001", text: LIVE_TEXT, type: "mcq", is_published: true, archived_at: null },
      { id: "c1000000-0000-4000-8000-000000000002", text: DRAFT_TEXT, type: "mcq", is_published: false, archived_at: null },
      { id: "c1000000-0000-4000-8000-000000000003", text: ARCHIVED_TEXT, type: "mcq", is_published: true, archived_at: ARCHIVED_AT },
    ],
  };
}

async function callMistakes(db, user = { id: USER_ID, email: "student@example.test" }) {
  globalThis.__MBH_DRAFT_LEAKS__ = { db, user };
  const { registerMistakesRoutes } = await import("../src/routes/tests/mistakes.ts");
  const app = new Hono();
  registerMistakesRoutes(app);
  const response = await app.request("/mistakes", {}, {});
  const text = await response.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { response, body, text };
}

test("GET /tests/mistakes: текст чернового и архивного вопроса скрыт, живой отдаётся, записи остаются", async () => {
  const fake = makeDb(mistakesTables());
  const { response, body, text } = await callMistakes(fake.db);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.ok, true);

  const items = body.data.items;
  assert.equal(items.length, 3, "все три ошибки остаются в журнале");
  const byQuestion = new Map(items.map((item) => [item.question_id, item]));

  const live = byQuestion.get("c1000000-0000-4000-8000-000000000001");
  const draft = byQuestion.get("c1000000-0000-4000-8000-000000000002");
  const archived = byQuestion.get("c1000000-0000-4000-8000-000000000003");
  assert.ok(live && draft && archived, "все записи на месте");

  assert.equal(live.question_text, LIVE_TEXT, "живой вопрос отдаёт текст");
  assert.equal(draft.question_text, "", "черновой вопрос не отдаёт текст");
  assert.equal(archived.question_text, "", "архивный вопрос не отдаёт текст");
  assert.equal(draft.answer_text, "неверный вариант", "свой неверный ответ виден");

  assert.equal(text.includes(DRAFT_TEXT), false, "текста черновика нет в ответе");
  assert.equal(text.includes(ARCHIVED_TEXT), false, "текста архива нет в ответе");

  const questionsQuery = fake.calls.find((call) => call.table === "questions");
  assert.ok(questionsQuery, "чтение вопросов было");
  assert.ok(questionsQuery.columns.includes("is_published"), `is_published читается: ${questionsQuery.columns}`);
  assert.ok(questionsQuery.columns.includes("archived_at"), `archived_at читается: ${questionsQuery.columns}`);
});

// ---------------------------------------------------------- matching-payload --

function matchRow(id, rightLabels, extra = {}) {
  return {
    id,
    type: "matching",
    options: [
      { key: "А", label: `Левая ${id.slice(-1)}` },
      { side: "right", key: "П1", label: rightLabels[0] },
      { side: "right", key: "П2", label: rightLabels[1] },
    ],
    answer: rightLabels.join("|"),
    ...extra,
  };
}

test("hydrateMatchingColumns: варианты черновика и архива не попадают в payload", async () => {
  const fake = makeDb({
    questions: [
      matchRow(LIVE_MATCH_ID, LIVE_RIGHT, { is_published: true, archived_at: null }),
      matchRow(DRAFT_MATCH_ID, DRAFT_RIGHT, { is_published: false, archived_at: null }),
      matchRow(ARCHIVED_MATCH_ID, ARCHIVED_RIGHT, { is_published: true, archived_at: ARCHIVED_AT }),
    ],
  });
  const { hydrateMatchingColumns } = await import("../src/routes/tests/matching-payload.ts");

  const snapshotLeftDraft = [{ key: "А", label: "Левая из снимка" }];
  const snapshotLeftArchived = [{ key: "А", label: "Левая архива из снимка" }];
  const questions = [
    { id: LIVE_MATCH_ID, type: "matching", options: [{ key: "А", label: "Левая живая из снимка" }], answer: "старый эталон" },
    { id: DRAFT_MATCH_ID, type: "matching", options: snapshotLeftDraft, answer: "старый черновой эталон" },
    { id: ARCHIVED_MATCH_ID, type: "matching", options: snapshotLeftArchived, answer: "старый архивный эталон" },
  ];

  await hydrateMatchingColumns(fake.db, questions);

  const live = questions.find((question) => question.id === LIVE_MATCH_ID);
  const draft = questions.find((question) => question.id === DRAFT_MATCH_ID);
  const archived = questions.find((question) => question.id === ARCHIVED_MATCH_ID);

  assert.ok(Array.isArray(live.match_right), "живой вопрос получает подписи правой колонки");
  assert.deepEqual([...live.match_right].sort(), [...LIVE_RIGHT].sort());
  assert.deepEqual(live.options, [{ key: "А", label: `Левая ${LIVE_MATCH_ID.slice(-1)}` }], "левая колонка из живой строки");

  assert.equal(Object.hasOwn(draft, "match_right"), false, "черновик не получает подписи");
  assert.deepEqual(draft.options, snapshotLeftDraft, "левая колонка черновика остаётся из снимка");
  assert.equal(Object.hasOwn(archived, "match_right"), false, "архив не получает подписи");
  assert.deepEqual(archived.options, snapshotLeftArchived, "левая колонка архива остаётся из снимка");

  const serialized = JSON.stringify(questions);
  for (const label of [...DRAFT_RIGHT, ...ARCHIVED_RIGHT]) {
    assert.equal(serialized.includes(label), false, `подпись «${label}» не утекла в payload`);
  }

  const questionsQuery = fake.calls.find((call) => call.table === "questions");
  assert.ok(questionsQuery, "чтение вопросов было");
  assert.ok(questionsQuery.filters.some((filter) => filter.startsWith("is_published eq true")), `фильтр is_published: ${JSON.stringify(questionsQuery.filters)}`);
  assert.ok(questionsQuery.filters.some((filter) => filter.startsWith("archived_at is null")), `фильтр archived_at: ${JSON.stringify(questionsQuery.filters)}`);
});

// ------------------------------------------------------------------ mastery --

function masteryTables() {
  return {
    test_attempts: [
      {
        id: ATTEMPT_ID,
        user_id: USER_ID,
        test_id: "test-full",
        status: "submitted",
        percent: 34,
        max_score: 3,
        started_at: "2026-12-05T10:00:00.000Z",
        finished_at: "2026-12-05T10:00:00.000Z",
        question_snapshot: [
          { id: LIVE_MATCH_ID },
          { id: DRAFT_MATCH_ID },
          { id: ARCHIVED_MATCH_ID },
        ],
        tests: { title: "Полный тест · Физиология почек", subject_id: SUBJECT_ID, topic_id: null },
      },
    ],
    test_answers: [
      { attempt_id: ATTEMPT_ID, question_id: LIVE_MATCH_ID, is_correct: true, graded_at: "2026-12-05T10:01:00.000Z" },
      { attempt_id: ATTEMPT_ID, question_id: DRAFT_MATCH_ID, is_correct: false, graded_at: "2026-12-05T10:02:00.000Z" },
      { attempt_id: ATTEMPT_ID, question_id: ARCHIVED_MATCH_ID, is_correct: false, graded_at: "2026-12-05T10:03:00.000Z" },
    ],
    questions: [
      { id: LIVE_MATCH_ID, topic_id: TOPIC_ID, subject_id: SUBJECT_ID, text: LIVE_TEXT, type: "single", is_published: true, archived_at: null },
      { id: DRAFT_MATCH_ID, topic_id: TOPIC_ID, subject_id: SUBJECT_ID, text: DRAFT_TEXT, type: "single", is_published: false, archived_at: null },
      { id: ARCHIVED_MATCH_ID, topic_id: TOPIC_ID, subject_id: SUBJECT_ID, text: ARCHIVED_TEXT, type: "single", is_published: true, archived_at: ARCHIVED_AT },
    ],
    topics: [{ id: TOPIC_ID, title: "Физиология почек" }],
  };
}

test("loadMastery: prompt чернового вопроса пуст, тема и мастерство считаются", async () => {
  const fake = makeDb(masteryTables());
  const { loadMastery } = await import("../src/lib/mastery-source.ts");
  const snapshot = await loadMastery(fake.db, USER_ID, { now: "2026-12-20T10:00:00.000Z", limit: 50 });

  const queue = snapshot.queue;
  const draft = queue.find((item) => item.question_id === DRAFT_MATCH_ID);
  const archived = queue.find((item) => item.question_id === ARCHIVED_MATCH_ID);
  const live = queue.find((item) => item.question_id === LIVE_MATCH_ID);

  assert.ok(draft, "черновой слабый вопрос остаётся в очереди");
  assert.ok(archived, "архивный слабый вопрос остаётся в очереди");
  assert.ok(live, "живой вопрос тоже в очереди");

  assert.equal(draft.prompt, null, "prompt черновика пуст");
  assert.equal(archived.prompt, null, "prompt архива пуст");
  assert.equal(live.prompt, LIVE_TEXT, "prompt живого вопроса как раньше");
  assert.equal(draft.topic_id, TOPIC_ID, "тема черновика сохраняется для плана");
  assert.equal(draft.topic_title, "Физиология почек");

  const serialized = JSON.stringify(snapshot);
  assert.equal(serialized.includes(DRAFT_TEXT), false, "текст черновика не ушёл в снимок мастерства");
  assert.equal(serialized.includes(ARCHIVED_TEXT), false, "текст архива не ушёл в снимок мастерства");

  assert.equal(snapshot.topics.length, 1, "тема посчитана");
  const topic = snapshot.topics[0];
  assert.equal(topic.topic_id, TOPIC_ID);
  assert.equal(topic.questions_in_source, 3, "в теме по-прежнему три вопроса снимка");
  assert.equal(topic.weak_open, 2, "два слабых вопроса (черновик и архив) остаются открытыми");
  assert.equal(topic.answered, 3);
  assert.equal(topic.correct, 1);
  assert.equal(topic.wrong, 2);

  const questionsQuery = fake.calls.find((call) => call.table === "questions");
  assert.ok(questionsQuery, "чтение метаданных вопросов было");
  assert.ok(questionsQuery.columns.includes("is_published"), `is_published читается: ${questionsQuery.columns}`);
  assert.ok(questionsQuery.columns.includes("archived_at"), `archived_at читается: ${questionsQuery.columns}`);
});
