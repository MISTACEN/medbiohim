/**
 * pack-347 (DRAFT-LEAK-SNAPSHOT): черновой (`is_published = false`) и
 * архивный (`archived_at != null`) вопрос, оставшийся в снимке попытки, не
 * показывается студенту ни в проверочном прогоне (`GET /tests/retest`), ни в
 * карточках (`POST /tests/attempts/:id/cards`).
 *
 * Снимок попытки хранит текст, варианты и эталон, но не признаки публикации —
 * поэтому оба маршрута сверяют id снимка с текущей строкой `questions`.
 *
 * Настоящий Hono-роутер `routes/tests.ts`, фейковый Supabase и подменённый
 * middleware/auth: проверяется ответ роута, а не исходник.
 *
 * Run: node --test test/draft-leaks-snapshot.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.com" };
const TEST_ID = "d1000000-0000-4000-8000-000000000001";
const ATTEMPT_ID = "a1000000-0000-4000-8000-000000000001";

const Q_DRAFT = "b1000000-0000-4000-8000-000000000001"; // черновик (is_published = false)
const Q_ARCH = "b1000000-0000-4000-8000-000000000002"; // архив (archived_at заполнен)
const Q_LIVE = "b1000000-0000-4000-8000-000000000003"; // живой (опубликован, не архив)
const Q_LIVE_OPEN = "b1000000-0000-4000-8000-000000000004"; // живой без вариантов

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_DRAFT_LEAK__;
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

const PACK_ID = "f0000000-0000-4000-8000-000000000001";

function makeDb(tables) {
  const state = { tables, inserts: [], queries: [] };

  const table = (name) => {
    const filters = {};
    const inFilters = [];
    let limit = null;
    let single = false;
    let mode = "select";
    let payload = null;

    const builder = {
      select() { return builder; },
      insert(rows) { mode = "insert"; payload = rows; return builder; },
      eq(column, value) { filters[column] = String(value); return builder; },
      in(column, values) { inFilters.push({ column, values: (values || []).map(String) }); return builder; },
      order() { return builder; },
      limit(value) { limit = value; return builder; },
      single() { single = true; return builder; },
      maybeSingle() { single = true; return builder; },
      then(resolve, reject) { return execute().then(resolve, reject); },
    };

    async function execute() {
      state.queries.push({ table: name, mode, filters: { ...filters } });
      const cfg = tables[name] || { rows: [] };
      if (cfg.error) return { data: null, error: cfg.error };
      if (mode === "insert") {
        const rows = (Array.isArray(payload) ? payload : [payload]).map((row, index) => ({
          id: name === "card_packs" ? PACK_ID : `${name}-${index}`,
          ...row,
        }));
        state.inserts.push({ table: name, rows });
        const result = rows.slice(0, limit ?? rows.length);
        return { data: single ? (result[0] ?? null) : result, error: null };
      }
      let matched = (cfg.rows || []).filter((row) => {
        for (const [column, value] of Object.entries(filters)) {
          const actual = at(row, column);
          if (actual === undefined || String(actual) !== value) return false;
        }
        for (const filter of inFilters) {
          if (!filter.values.some((value) => String(at(row, filter.column)) === value)) return false;
        }
        return true;
      });
      if (limit != null) matched = matched.slice(0, limit);
      return { data: single ? (matched[0] ?? null) : matched, error: null };
    }

    return builder;
  };

  state.db = { from: table };
  return state;
}

/* ------------------------------- фикстуры -------------------------------- */

const OPTIONS = [
  { label: "Альфа", correct: false },
  { label: "Бета", correct: true },
];

/** Снимок попытки: признаков публикации в нём нет — как в проде. */
function snapshot() {
  return [
    { id: Q_DRAFT, type: "mcq", text: "Черновой вопрос", answer: "Верный ответ: Бета", options: OPTIONS },
    { id: Q_ARCH, type: "mcq", text: "Архивный вопрос", answer: "Верный ответ: Бета", options: OPTIONS },
    { id: Q_LIVE, type: "mcq", text: "Живой вопрос", answer: "Верный ответ: Бета", options: OPTIONS },
  ];
}

/** Текущие строки `questions`: черновик, архив и живой вопрос. */
const QUESTION_ROWS = [
  { id: Q_DRAFT, answer_status: "known", is_published: false, archived_at: null },
  { id: Q_ARCH, answer_status: "known", is_published: true, archived_at: "2026-12-01T00:00:00.000Z" },
  { id: Q_LIVE, answer_status: "known", is_published: true, archived_at: null },
  { id: Q_LIVE_OPEN, answer_status: "known", is_published: true, archived_at: null },
];

function attemptRow(snapshotRows, overrides = {}) {
  return {
    id: ATTEMPT_ID,
    test_id: TEST_ID,
    user_id: USER.id,
    status: "submitted",
    score: 0,
    max_score: snapshotRows.length,
    percent: 0,
    started_at: "2026-12-23T10:00:00.000Z",
    finished_at: "2026-12-23T10:20:00.000Z",
    parent_attempt_id: null,
    attempt_kind: "regular",
    question_snapshot: snapshotRows,
    tests: {
      id: TEST_ID,
      title: "Биохимия: итоговый",
      subject_id: null,
      subjects: { name: "Биохимия", slug: "biochemistry" },
    },
    ...overrides,
  };
}

/** Ни один вопрос не зачтён → все оцениваемые позиции снимка «слабые». */
function answerRows(snapshotRows, correctIds = []) {
  return snapshotRows.map((question) => ({
    attempt_id: ATTEMPT_ID,
    question_id: question.id,
    is_correct: correctIds.includes(question.id),
    score: correctIds.includes(question.id) ? 1 : 0,
    grading_status: "graded",
  }));
}

function stateWith({ snapshotRows = snapshot(), questions = QUESTION_ROWS, correctIds = [] } = {}) {
  const state = makeDb({
    test_attempts: { rows: [attemptRow(snapshotRows)] },
    test_questions: { rows: [] },
    test_answers: { rows: answerRows(snapshotRows, correctIds) },
    questions: Array.isArray(questions) ? { rows: questions } : questions,
    tests: { rows: [{ id: TEST_ID, title: "Биохимия: итоговый", subject_id: null }] },
    subjects: { rows: [] },
    card_packs: { rows: [] },
    card_pack_items: { rows: [] },
  });
  state.user = USER;
  return state;
}

async function request(state, path, init = {}) {
  globalThis.__MBH_DRAFT_LEAK__ = state;
  const { default: tests } = await import("../src/routes/tests.ts");
  const app = new Hono();
  app.route("/api/v1/tests", tests);
  return app.request(`/api/v1/tests${path}`, init, {});
}

function postJson(body) {
  return { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

/* --------------------------------- тесты --------------------------------- */

test("(а) ретест: черновой и архивный из снимка не попадают в вопросы и в total", async () => {
  const state = stateWith();
  const response = await request(state, `/retest?attempt=${ATTEMPT_ID}`);
  assert.equal(response.status, 200);
  const { data } = await response.json();

  // В снимке три вопроса, оцениваемый один — живой: черновик и архив
  // исключены из gradable, значит и из total, и из weak, и из before.correct.
  assert.deepEqual(data.before, { correct: 0, total: 1 });
  assert.equal(data.after, null);
  assert.deepEqual(data.questions.map((question) => question.id), [Q_LIVE]);
  assert.equal(data.questions[0].number, 3, "номер — позиция в исходном снимке");
  const raw = JSON.stringify(data);
  assert.ok(!raw.includes("Черновой вопрос"), "текст черновика не уходит студенту");
  assert.ok(!raw.includes("Архивный вопрос"), "текст архивного вопроса не уходит студенту");
});

test("(б) карточки: черновой и архивный из снимка не становятся карточками", async () => {
  const state = stateWith();
  const response = await request(state, `/attempts/${ATTEMPT_ID}/cards`, postJson({}));
  assert.equal(response.status, 201, JSON.stringify(await response.clone().json()));
  const { data } = await response.json();

  assert.equal(data.pack_id, PACK_ID);
  assert.equal(data.card_count, 1, "карточка только живая");
  const items = state.inserts.filter((entry) => entry.table === "card_pack_items").flatMap((entry) => entry.rows);
  assert.deepEqual(items.map((item) => item.front), ["Живой вопрос"]);
  assert.deepEqual(items.map((item) => item.back), ["Бета"]);
  const raw = JSON.stringify(items);
  assert.ok(!raw.includes("Черновой вопрос"), "черновик не попал в карточки");
  assert.ok(!raw.includes("Архивный вопрос"), "архив не попал в карточки");
});

test("(б2) карточки «по ошибкам»: выбранный черновик тоже отфильтрован", async () => {
  const state = stateWith();
  const response = await request(
    state,
    `/attempts/${ATTEMPT_ID}/cards`,
    postJson({ question_ids: [Q_DRAFT, Q_LIVE] }),
  );
  assert.equal(response.status, 201);
  const { data } = await response.json();

  assert.equal(data.card_count, 1);
  const items = state.inserts.filter((entry) => entry.table === "card_pack_items").flatMap((entry) => entry.rows);
  assert.deepEqual(items.map((item) => item.front), ["Живой вопрос"]);
});

test("(в) живой вопрос по-прежнему отдаётся с вариантами и эталоном в повторе", async () => {
  const state = stateWith();
  const response = await request(state, `/retest?attempt=${ATTEMPT_ID}`);
  const { data } = await response.json();

  const [live] = data.questions;
  assert.equal(live.id, Q_LIVE);
  assert.equal(live.text, "Живой вопрос");
  assert.equal(live.answer, "Бета", "эталон — текст зачтённого варианта");
  assert.deepEqual(live.options.map((option) => option.label), ["Альфа", "Бета"]);
});

test("(в2) живой вопрос без вариантов отдаёт карточку с эталоном из снимка", async () => {
  const snapshotRows = [{ id: Q_LIVE_OPEN, type: "open", text: "Живой открытый вопрос", answer: "Митохондрии", options: [] }];
  const state = stateWith({ snapshotRows });
  const response = await request(state, `/attempts/${ATTEMPT_ID}/cards`, postJson({}));
  assert.equal(response.status, 201);
  const { data } = await response.json();

  assert.equal(data.card_count, 1);
  const items = state.inserts.filter((entry) => entry.table === "card_pack_items").flatMap((entry) => entry.rows);
  assert.deepEqual(items.map((item) => item.front), ["Живой открытый вопрос"]);
  assert.deepEqual(items.map((item) => item.back), ["Митохондрии"]);
});

test("(г) таблица questions недоступна — черновик из снимка всё равно не отдаётся", async () => {
  const snapshotRows = [
    { id: Q_DRAFT, type: "mcq", text: "Черновой вопрос", answer: "Верный ответ: Бета", options: OPTIONS, is_published: false },
    { id: Q_LIVE, type: "mcq", text: "Живой вопрос", answer: "Верный ответ: Бета", options: OPTIONS },
  ];
  const state = stateWith({
    snapshotRows,
    questions: { error: { message: "relation questions недоступна" } },
  });
  const retest = await request(state, `/retest?attempt=${ATTEMPT_ID}`);
  assert.equal(retest.status, 200);
  const { data } = await retest.json();

  assert.deepEqual(data.before, { correct: 0, total: 1 });
  assert.deepEqual(data.questions.map((question) => question.id), [Q_LIVE]);
});
