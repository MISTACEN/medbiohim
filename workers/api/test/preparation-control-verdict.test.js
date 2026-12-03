/**
 * B-005: в контрольном режиме API не должен раскрывать вердикт по ответу до
 * завершения попытки. Утечка шла через `grading` в ответе сохранения ответа
 * (PATCH /tests/preparation/:id) и через `answers[]` в GET сессии: клиент видел
 * is_correct/score и мог сдавать тест, подбирая ответы.
 *
 * Проверяем настоящий planner.js на фейковом Supabase REST (как
 * preparation-full-bank-start.test.js), без сети и без реальных данных.
 * Run: node --test test/preparation-control-verdict.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  startSupabasePreparation,
  getSupabasePreparation,
  saveSupabasePreparation,
  finishSupabasePreparation,
} from "../../../integrations/cloudflare-api/src/planner.js";

const TEST_ID = "11111111-1111-4111-8111-111111111111";
const GROUP_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const SUBJECT_ID = "44444444-4444-4444-8444-444444444444";
const MODULE_ID = "55555555-5555-4555-8555-555555555555";
const TOPIC_ID = "66666666-6666-4666-8666-666666666666";
const Q1 = "00000000-0000-4000-8000-000000000001";
const Q2 = "00000000-0000-4000-8000-000000000002";

const QUESTIONS = [
  {
    id: Q1,
    subject_id: SUBJECT_ID,
    module_id: MODULE_ID,
    topic_id: TOPIC_ID,
    type: "single",
    text: "Первый вопрос",
    answer: "А",
    options: [{ key: "А", label: "Верный вариант" }, { key: "Б", label: "Неверный вариант" }],
    explanation: null,
    is_published: true,
    created_at: "2026-01-01T00:00:01.000Z",
  },
  {
    id: Q2,
    subject_id: SUBJECT_ID,
    module_id: MODULE_ID,
    topic_id: TOPIC_ID,
    type: "single",
    text: "Второй вопрос",
    answer: "Б",
    options: [{ key: "А", label: "Неверный вариант" }, { key: "Б", label: "Верный вариант" }],
    explanation: null,
    is_published: true,
    created_at: "2026-01-01T00:00:02.000Z",
  },
];

const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "anon-key" };
// Вердикт — это не только is_correct: уверенность/статус проверки и флаги
// верных вариантов тоже выдают правильность ответа.
const VERDICT_FIELDS = [
  "is_correct", "score", "confidence", "grading_status", "grading_source",
  "grading_confidence", "grading_feedback", "correct_keys", "correct_indexes",
  "answer_display", "answer_snapshot",
];

function response(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    async json() { return data; },
    async text() { return JSON.stringify(data); },
  };
}

function makeFetcher() {
  const state = { sessions: [], results: [], sessionSeq: 0, resultSeq: 0 };

  const match = (row, params) => Object.entries(params).every(([key, value]) => {
    if (["select", "order", "limit", "offset", "on_conflict"].includes(key)) return true;
    const raw = String(value);
    if (raw.startsWith("eq.")) return String(row[key]) === raw.slice(3);
    if (raw.startsWith("neq.")) return String(row[key]) !== raw.slice(4);
    if (raw.startsWith("in.(")) {
      const list = raw.slice(4, -1).split(",").map((item) => item.trim().replace(/^"|"$/g, ""));
      return list.includes(String(row[key]));
    }
    return true;
  });
  const filterRows = (rows, params) => rows.filter((row) => match(row, params));

  async function fetcher(input, init = {}) {
    const url = new URL(String(input));
    // URLSearchParams не перебирается Object.entries: фильтры превращаем в
    // обычный объект, иначе match() видит пустые параметры и «находит» всё.
    const params = Object.fromEntries(url.searchParams.entries());
    const method = (init.method || "GET").toUpperCase();
    const body = init.body ? JSON.parse(String(init.body)) : null;
    const limit = Math.min(2000, Number(params.limit || 1000));
    const offset = Math.max(0, Number(params.offset || 0));
    const page = (rows) => response(rows.slice(offset, offset + limit));

    if (url.pathname === "/auth/v1/user") return response({ id: USER_ID, email: "student@example.test" });

    const table = url.pathname.replace("/rest/v1/", "");
    if (table.startsWith("rpc/")) return response({});

    if (table === "group_memberships") {
      return response([{ group_id: GROUP_ID, groups: { id: GROUP_ID, name: "Группа", code: "G-1", course_number: 2, specialty_slug: null, is_active: true } }]);
    }
    if (table === "topics") {
      return response([{ id: TOPIC_ID, title: "Тема", order_index: 0, module_id: MODULE_ID, is_published: true, archived_at: null }]);
    }
    if (table === "modules") return response([]);
    if (table === "tests") {
      return response([{ id: TEST_ID, title: "Контрольная", subject_id: SUBJECT_ID, module_id: null, topic_id: null, is_published: true, time_limit_sec: null }]);
    }
    if (table === "test_questions") {
      return page(QUESTIONS.map((row, index) => ({ question_id: row.id, order_index: index })));
    }
    if (table === "questions") {
      const idFilter = String(params.id || "");
      const ids = idFilter.startsWith("in.(") ? idFilter.slice(4, -1).split(",") : null;
      const rows = ids ? QUESTIONS.filter((row) => ids.includes(row.id)) : QUESTIONS;
      return page(rows);
    }

    if (table === "test_preparation_sessions") {
      if (method === "POST") {
        state.sessionSeq += 1;
        const created = {
          id: `00000000-0000-4000-8000-50000000000${state.sessionSeq}`,
          status: "in_progress",
          completed_at: null,
          ...body,
        };
        state.sessions.push(created);
        return response([{ ...created }], 201);
      }
      if (method === "PATCH") {
        const found = filterRows(state.sessions, params);
        for (const row of found) Object.assign(row, body);
        return response(found.map((row) => ({ ...row })));
      }
      if (method === "DELETE") {
        const found = new Set(filterRows(state.sessions, params));
        state.sessions = state.sessions.filter((row) => !found.has(row));
        return response([], 204);
      }
      return page(filterRows(state.sessions, params).map((row) => ({ ...row })));
    }

    if (table === "test_preparation_results") {
      if (method === "POST") {
        const key = `${body.session_id}:${body.question_id}`;
        const existing = state.results.find((row) => `${row.session_id}:${row.question_id}` === key);
        if (existing) {
          Object.assign(existing, body);
          return response([{ ...existing }], 201);
        }
        state.resultSeq += 1;
        const created = { id: `00000000-0000-4000-8000-60000000000${state.resultSeq}`, ...body };
        state.results.push(created);
        return response([{ ...created }], 201);
      }
      if (method === "PATCH") {
        const found = filterRows(state.results, params);
        for (const row of found) Object.assign(row, body);
        return response(found.map((row) => ({ ...row })));
      }
      if (method === "DELETE") {
        const found = new Set(filterRows(state.results, params));
        state.results = state.results.filter((row) => !found.has(row));
        return response([], 204);
      }
      return page(filterRows(state.results, params).map((row) => ({ ...row })));
    }

    return response([]);
  }

  return { fetcher, state };
}

const authed = (path, method, body) =>
  new Request("https://app.example" + path, {
    method,
    headers: { authorization: "Bearer test-token", "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function start(fetcher, experience) {
  const body = { mode: "count", question_limit: 2, experience };
  const result = await startSupabasePreparation(
    authed(`/api/v1/tests/${TEST_ID}/preparation/start`, "POST", body),
    env,
    TEST_ID,
    body,
    fetcher,
  );
  assert.equal(result.ok, true, "старт сессии: " + JSON.stringify(result));
  return result.data.session.id;
}

/**
 * Варианты перемешиваются в снимке сессии, поэтому ключ верного ответа берём
 * из сохранённой сессии, а не из исходного банка: иначе тест зависел бы от
 * случайного порядка (Fisher–Yates).
 */
function keysFor(state, questionId) {
  const session = state.sessions[state.sessions.length - 1];
  const snapshot = session.question_snapshot;
  const question = snapshot.find((row) => row.id === questionId);
  const options = Array.isArray(question.options) ? question.options : [];
  const correct = options.find((option) => option.correct === true);
  const wrong = options.find((option) => option.correct !== true);
  return { correct: String(correct.key), wrong: String(wrong.key) };
}

function save(fetcher, sessionId, payload) {
  return saveSupabasePreparation(
    authed(`/api/v1/tests/preparation/${sessionId}`, "PATCH", payload),
    env,
    sessionId,
    payload,
    fetcher,
  );
}

function get(fetcher, sessionId, opts = {}) {
  const suffix = opts.oral ? "?oral=1" : "";
  return getSupabasePreparation(
    authed(`/api/v1/tests/preparation/${sessionId}${suffix}`, "GET"),
    env,
    sessionId,
    fetcher,
  );
}

function assertNoVerdict(grading, where) {
  assert.ok(grading && typeof grading === "object", `${where}: grading должен быть объектом подтверждения`);
  for (const field of VERDICT_FIELDS) {
    assert.ok(!(field in grading), `${where}: поле ${field} утекло до завершения попытки: ${JSON.stringify(grading)}`);
  }
}

test("B-005: control — сохранение ответа не отдаёт вердикт", async () => {
  const { fetcher, state } = makeFetcher();
  const sessionId = await start(fetcher, "control");
  const { correct } = keysFor(state, Q1);

  const saved = await save(fetcher, sessionId, { question_id: Q1, answer_text: correct });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assert.ok(!/"(is_correct|correct_keys|grading_feedback|answer_display)"/.test(JSON.stringify(saved.data)),
    "во всём теле ответа не должно быть вердикта: " + JSON.stringify(saved.data));
});

test("B-005: control — клиентский reveal:true не обходит запрет", async () => {
  const { fetcher, state } = makeFetcher();
  const sessionId = await start(fetcher, "control");
  const { correct } = keysFor(state, Q1);

  // Раньше решение принимал сам клиент: reveal:true в теле возвращал эталон.
  const saved = await save(fetcher, sessionId, { question_id: Q1, answer_text: correct, reveal: true });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assertNoVerdict(saved.data.grading, "PATCH ответа c reveal:true (control)");
});

test("B-005: control — GET сессии не отдаёт вердикты сохранённых ответов", async () => {
  const { fetcher, state } = makeFetcher();
  const sessionId = await start(fetcher, "control");
  const { correct } = keysFor(state, Q1);
  await save(fetcher, sessionId, { question_id: Q1, answer_text: correct });

  const got = await get(fetcher, sessionId);
  assert.equal(got.ok, true, JSON.stringify(got));
  assert.equal(got.data.answers.length, 1);
  const answer = got.data.answers[0];
  assert.equal(answer.answer_text, correct, "текст ответа восстанавливается как раньше");
  for (const field of VERDICT_FIELDS) {
    assert.ok(!(field in answer), `GET (control): поле ${field} утекло: ${JSON.stringify(answer)}`);
  }
  // Вопросы до завершения — без эталона и без correct-флагов (это уже работало).
  assert.ok(got.data.questions.every((question) => question.answer === undefined && question.correct_keys === undefined));
  assert.ok(got.data.questions.every((question) => (question.options || []).every((option) => !("correct" in option))));
});

test("B-005: solve/exam — вердикт тоже скрыт (не только control)", async () => {
  for (const experience of ["solve", "exam"]) {
    const { fetcher, state } = makeFetcher();
    const sessionId = await start(fetcher, experience);
    const { correct } = keysFor(state, Q1);
    const saved = await save(fetcher, sessionId, { question_id: Q1, answer_text: correct });
    assert.equal(saved.ok, true, experience + ": " + JSON.stringify(saved));
    assertNoVerdict(saved.data.grading, `PATCH ответа (${experience})`);
    const got = await get(fetcher, sessionId);
    assert.equal(got.ok, true, experience + ": " + JSON.stringify(got));
    for (const field of VERDICT_FIELDS) {
      assert.ok(!(field in got.data.answers[0]), `GET (${experience}): поле ${field} утекло`);
    }
  }
});

test("B-005: prepare — вердикт по-прежнему сразу (регрессия)", async () => {
  const { fetcher, state } = makeFetcher();
  const sessionId = await start(fetcher, "prepare");
  const { correct, wrong } = keysFor(state, Q1);

  // Клиент подготовки флаг reveal не обязан присылать: режим решает сервер.
  const saved = await save(fetcher, sessionId, { question_id: Q1, answer_text: correct });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  const grading = saved.data.grading;
  assert.equal(grading.is_correct, true, "prepare: верный ответ засчитан сразу");
  assert.equal(grading.score, 100);
  assert.deepEqual(grading.correct_keys, [correct]);
  assert.ok(String(grading.answer_display || "").length > 0, "prepare: эталон показывается сразу");

  const bad = await save(fetcher, sessionId, { question_id: Q1, answer_text: wrong });
  assert.equal(bad.data.grading.is_correct, false, "prepare: неверный ответ сразу виден");
  assert.equal(bad.data.grading.score, 0);

  // Возобновление тренировки: вердикт восстанавливается вместе с ответом.
  const got = await get(fetcher, sessionId);
  assert.equal(got.ok, true, JSON.stringify(got));
  const restored = got.data.answers.find((row) => row.question_id === Q1);
  assert.equal(restored.is_correct, false);
  assert.deepEqual(restored.correct_keys, [correct]);
  assert.ok(String(restored.grading_feedback || "").length > 0);
});

test("B-005: control — после завершения отдаётся полный вердикт", async () => {
  const { fetcher, state } = makeFetcher();
  const sessionId = await start(fetcher, "control");
  const q1 = keysFor(state, Q1);
  const q2 = keysFor(state, Q2);
  await save(fetcher, sessionId, { question_id: Q1, answer_text: q1.correct });
  await save(fetcher, sessionId, { question_id: Q2, answer_text: q2.wrong });

  const finished = await finishSupabasePreparation(
    authed(`/api/v1/tests/preparation/${sessionId}/finish`, "POST", {}),
    env,
    sessionId,
    fetcher,
  );
  assert.equal(finished.ok, true, JSON.stringify(finished));
  assert.equal(finished.data.stats.correct, 1, "после завершения вердикт считается как раньше");

  const got = await get(fetcher, sessionId);
  assert.equal(got.ok, true, JSON.stringify(got));
  const first = got.data.answers.find((row) => row.question_id === Q1);
  const second = got.data.answers.find((row) => row.question_id === Q2);
  assert.equal(first.is_correct, true, "завершённая попытка: is_correct отдаётся");
  assert.equal(first.score, 100);
  assert.deepEqual(first.correct_keys, [q1.correct]);
  assert.ok(String(first.answer_display || "").length > 0);
  assert.equal(second.is_correct, false);
  assert.ok(String(first.grading_feedback || "").length > 0, "завершённая попытка: feedback отдаётся");
  assert.ok(got.data.questions.every((question) => question.correct_keys !== undefined && question.answer !== undefined));
});

/** Все ключи на всех уровнях ответа: вердикт не должен утечь ни в одном из них. */
function collectKeys(value, out = []) {
  if (!value || typeof value !== "object") return out;
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, out);
    return out;
  }
  for (const [key, child] of Object.entries(value)) {
    out.push(key);
    collectKeys(child, out);
  }
  return out;
}

const VERDICT_KEYS = [
  "is_correct", "score", "confidence", "grading_status", "grading_source",
  "grading_confidence", "grading_feedback", "correct_keys", "correct_indexes",
  "answer_display", "answer_snapshot", "correct",
];

test("B-005: exam — во всём теле PATCH нет ни вердикта, ни уверенности", async () => {
  const { fetcher, state } = makeFetcher();
  const sessionId = await start(fetcher, "exam");
  const { correct } = keysFor(state, Q1);

  // reveal:true от клиента ничего не меняет: режим решает сервер по сессии.
  const saved = await save(fetcher, sessionId, { question_id: Q1, answer_text: correct, reveal: true });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  const leaked = collectKeys(saved.data).filter((key) => VERDICT_KEYS.includes(key));
  assert.deepEqual(leaked, [], "exam (PATCH): в ответе утёк вердикт: " + JSON.stringify(saved.data));
  assert.equal(saved.data.grading.saved, true);
  assert.equal(typeof saved.data.grading.feedback, "string");
});

test("B-005: control — ?oral=1 не отдаёт эталон до завершения", async () => {
  const { fetcher } = makeFetcher();
  const sessionId = await start(fetcher, "control");
  const got = await get(fetcher, sessionId, { oral: true });
  assert.equal(got.ok, true, JSON.stringify(got));
  assert.ok(got.data.questions.length > 0, "в сессии должны быть вопросы");
  for (const question of got.data.questions) {
    assert.ok(!("answer_display" in question), "GET ?oral=1 (control): эталон утёк: " + JSON.stringify(question));
    assert.ok(!("answer" in question), "GET ?oral=1 (control): текстовый эталон утёк");
  }
});

test("B-005: prepare — ?oral=1 по-прежнему отдаёт эталон устному тренажёру", async () => {
  const { fetcher } = makeFetcher();
  const sessionId = await start(fetcher, "prepare");
  const got = await get(fetcher, sessionId, { oral: true });
  assert.equal(got.ok, true, JSON.stringify(got));
  assert.ok(got.data.questions.some((question) => String(question.answer_display || "").length > 0),
    "prepare ?oral=1: эталон нужен устному тренажёру");
});

test("B-005: control — finish отдаёт полный результат, ведомость и процент как раньше", async () => {
  const { fetcher, state } = makeFetcher();
  const sessionId = await start(fetcher, "control");
  const q1 = keysFor(state, Q1);
  const q2 = keysFor(state, Q2);
  await save(fetcher, sessionId, { question_id: Q1, answer_text: q1.correct });
  await save(fetcher, sessionId, { question_id: Q2, answer_text: q2.wrong });

  const finished = await finishSupabasePreparation(
    authed(`/api/v1/tests/preparation/${sessionId}/finish`, "POST", {}),
    env,
    sessionId,
    fetcher,
  );
  assert.equal(finished.ok, true, JSON.stringify(finished));
  const stats = finished.data.stats;
  assert.equal(stats.total, 2);
  assert.equal(stats.answered, 2);
  assert.equal(stats.correct, 1);
  assert.equal(stats.wrong, 1);
  assert.equal(stats.percent, 50, "процент считается по прежней формуле");
  assert.equal(stats.topics.length, 1);
  assert.deepEqual(
    { total: stats.topics[0].total, correct: stats.topics[0].correct, percent: stats.topics[0].percent },
    { total: 2, correct: 1, percent: 50 },
    "ведомость по темам не изменилась",
  );
  // После завершения сервер обязан вернуть сами вердикты — это разбор попытки.
  assert.equal(finished.data.errors.length, 2);
  assert.ok(finished.data.errors.every((row) => typeof row.is_correct === "boolean"));
  assert.ok(finished.data.errors.every((row) => typeof row.score === "number"));
});
