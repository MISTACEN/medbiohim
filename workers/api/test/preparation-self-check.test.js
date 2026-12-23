/**
 * pack-284 / pack-295: «вопрос без эталона» в подготовке (`planner.js`) — это
 * не только `answer_status = 'missing'`, но и `self_check` (самопроверка без
 * эталона). Политика та же, что в воркере (`routes/tests/answer-status.ts`,
 * `NO_ANSWER_STATUSES = {missing, self_check}`):
 *
 * - `control`/`exam`: вопросы из NO_ANSWER_STATUSES не попадают в выборку;
 * - выдача вопроса: вопрос получает СВОЙ статус (`missing` / `self_check`);
 * - финиш: вопросы без эталона не входят в total / topic.total / percent /
 *   unanswered / answered.
 *
 * Проверяем настоящий planner.js на фейковом Supabase REST (как
 * preparation-control-verdict.test.js), без сети и без реальных данных.
 * Run: node --test test/preparation-self-check.test.js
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
const Q_KNOWN = "00000000-0000-4000-8000-000000000001";
const Q_SELF = "00000000-0000-4000-8000-000000000002";
const Q_MISSING = "00000000-0000-4000-8000-000000000003";

const base = {
  subject_id: SUBJECT_ID,
  module_id: MODULE_ID,
  topic_id: TOPIC_ID,
  explanation: null,
  is_published: true,
};

const QUESTIONS = [
  {
    ...base,
    id: Q_KNOWN,
    type: "single",
    text: "Вопрос с эталоном",
    answer: "А",
    options: [{ key: "А", label: "Верный вариант" }, { key: "Б", label: "Неверный вариант" }],
    answer_status: "known",
    created_at: "2026-01-01T00:00:01.000Z",
  },
  {
    ...base,
    id: Q_SELF,
    type: "open",
    text: "Вопрос-самопроверка без эталона",
    answer: "",
    options: [],
    answer_status: "self_check",
    created_at: "2026-01-01T00:00:02.000Z",
  },
  {
    ...base,
    id: Q_MISSING,
    type: "open",
    text: "Вопрос без эталона (missing)",
    answer: "",
    options: [],
    answer_status: "missing",
    created_at: "2026-01-01T00:00:03.000Z",
  },
];

const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "anon-key" };

function response(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    async json() { return data; },
    async text() { return JSON.stringify(data); },
  };
}

function makeFetcher(questions = QUESTIONS) {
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
      return response([{ id: TEST_ID, title: "Самопроверка", subject_id: SUBJECT_ID, module_id: null, topic_id: null, is_published: true, time_limit_sec: null }]);
    }
    if (table === "test_questions") {
      return page(questions.map((row, index) => ({ question_id: row.id, order_index: index })));
    }
    if (table === "questions") {
      const idFilter = String(params.id || "");
      const ids = idFilter.startsWith("in.(") ? idFilter.slice(4, -1).split(",") : null;
      const rows = ids ? questions.filter((row) => ids.includes(row.id)) : questions;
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

async function start(fetcher, experience, limit = 3) {
  const body = { mode: "count", question_limit: limit, experience };
  return startSupabasePreparation(
    authed(`/api/v1/tests/${TEST_ID}/preparation/start`, "POST", body),
    env,
    TEST_ID,
    body,
    fetcher,
  );
}

function get(fetcher, sessionId) {
  return getSupabasePreparation(authed(`/api/v1/tests/preparation/${sessionId}`, "GET"), env, sessionId, fetcher);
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

function finish(fetcher, sessionId) {
  return finishSupabasePreparation(
    authed(`/api/v1/tests/preparation/${sessionId}/finish`, "POST", {}),
    env,
    sessionId,
    fetcher,
  );
}

/** Ключ верного варианта — из снимка сессии: варианты перемешиваются. */
function keysFor(state, questionId) {
  const session = state.sessions[state.sessions.length - 1];
  const question = session.question_snapshot.find((row) => row.id === questionId);
  const options = Array.isArray(question.options) ? question.options : [];
  const correct = options.find((option) => option.correct === true);
  return String(correct.key);
}

test("pack-284: control/exam — self_check и missing не попадают в выборку, known остаётся", async () => {
  for (const experience of ["control", "exam"]) {
    const { fetcher, state } = makeFetcher();
    const result = await start(fetcher, experience, 3);
    assert.equal(result.ok, true, `${experience}: ` + JSON.stringify(result));
    assert.deepEqual(result.data.question_ids, [Q_KNOWN], `${experience}: в выборке только вопрос с эталоном`);
    assert.equal(result.data.total_questions, 1, `${experience}: total_questions без вопросов без эталона`);
    const groupIds = result.data.groups.flatMap((group) => group.question_ids);
    assert.deepEqual(groupIds, [Q_KNOWN], `${experience}: groups тоже без self_check/missing`);
    const snapshot = state.sessions[state.sessions.length - 1].question_snapshot;
    assert.deepEqual(snapshot.map((row) => row.id), [Q_KNOWN], `${experience}: в снимке сессии только оцениваемые`);
  }
});

test("pack-284/SELF-CHECK-UI-MODE: control/exam — если в тесте только self_check/missing, старт отвечает 422 NO_GRADABLE_QUESTIONS", async () => {
  const onlyNoAnswer = QUESTIONS.filter((row) => row.id !== Q_KNOWN);
  for (const experience of ["control", "exam"]) {
    const { fetcher, state } = makeFetcher(onlyNoAnswer);
    const result = await start(fetcher, experience, 3);
    assert.equal(result.ok, false, `${experience}: ` + JSON.stringify(result));
    assert.equal(result.status, 422, experience);
    // Тот же код и текст, что у старта попытки (answer-status.ts), а не
    // «в тесте нет вопросов с эталоном»: студенту ясно, что тест — самопроверка.
    assert.equal(result.code, "NO_GRADABLE_QUESTIONS", experience);
    assert.match(String(result.message), /самопровер/i, `${experience}: ${result.message}`);
    assert.equal(state.sessions.length, 0, `${experience}: сессия не создаётся`);
  }
});

test("pack-284/SELF-CHECK-UI-MODE: prepare/solve — тест из одних самопроверок стартует как раньше", async () => {
  const onlyNoAnswer = QUESTIONS.filter((row) => row.id !== Q_KNOWN);
  for (const experience of ["prepare", "solve"]) {
    const { fetcher } = makeFetcher(onlyNoAnswer);
    const result = await start(fetcher, experience, 3);
    assert.equal(result.ok, true, `${experience}: ` + JSON.stringify(result));
    assert.deepEqual([...result.data.question_ids].sort(), [Q_SELF, Q_MISSING].sort(), experience);
  }
});

test("pack-284: prepare — выборка не изменилась (все три вопроса остаются)", async () => {
  const { fetcher, state } = makeFetcher();
  const result = await start(fetcher, "prepare", 3);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.deepEqual([...result.data.question_ids].sort(), [Q_KNOWN, Q_SELF, Q_MISSING].sort());
  assert.equal(result.data.total_questions, 3);
  // Пометка «без эталона» едет в снимке своим статусом, а не только missing.
  const snapshot = state.sessions[state.sessions.length - 1].question_snapshot;
  const byId = new Map(snapshot.map((row) => [row.id, row]));
  assert.equal(byId.get(Q_SELF).answer_status, "self_check");
  assert.equal(byId.get(Q_MISSING).answer_status, "missing");
  assert.equal(byId.get(Q_KNOWN).answer_status, "known");
});

test("pack-284: выдача вопроса — self_check получает свой answer_status, missing — missing, known — без пометки", async () => {
  for (const experience of ["prepare", "solve"]) {
    const { fetcher } = makeFetcher();
    const started = await start(fetcher, experience, 3);
    assert.equal(started.ok, true, experience + ": " + JSON.stringify(started));
    const sessionId = started.data.session.id;

    const got = await get(fetcher, sessionId);
    assert.equal(got.ok, true, experience + ": " + JSON.stringify(got));
    const byId = new Map(got.data.questions.map((question) => [String(question.id), question]));
    assert.equal(byId.get(Q_SELF).answer_status, "self_check",
      `${experience}: вопрос-самопроверка должен быть помечен своим статусом`);
    assert.equal(byId.get(Q_MISSING).answer_status, "missing", `${experience}: missing остаётся missing`);
    assert.ok(!("answer_status" in byId.get(Q_KNOWN)),
      `${experience}: вопрос с эталоном пометку не получает: ` + JSON.stringify(byId.get(Q_KNOWN)));
  }
});

test("pack-284: финиш — self_check не входит в total, topic.total, percent, unanswered и answered", async () => {
  const { fetcher, state } = makeFetcher();
  const started = await start(fetcher, "prepare", 3);
  assert.equal(started.ok, true, JSON.stringify(started));
  const sessionId = started.data.session.id;
  const correct = keysFor(state, Q_KNOWN);

  const right = await save(fetcher, sessionId, { question_id: Q_KNOWN, answer_text: correct });
  assert.equal(right.ok, true, JSON.stringify(right));
  assert.equal(right.data.grading.is_correct, true, "known-вопрос оценивается как раньше");
  // Ответ на вопрос-самопроверку сохранён, но эталона у вопроса нет.
  const selfSaved = await save(fetcher, sessionId, { question_id: Q_SELF, answer_text: "мой ответ своими словами" });
  assert.equal(selfSaved.ok, true, JSON.stringify(selfSaved));

  const finished = await finish(fetcher, sessionId);
  assert.equal(finished.ok, true, JSON.stringify(finished));
  const stats = finished.data.stats;
  assert.equal(stats.total, 1, "total считает только оцениваемые вопросы");
  assert.equal(stats.answered, 1, "answered считает только ответы на оцениваемые вопросы");
  assert.equal(stats.correct, 1);
  assert.equal(stats.percent, 100, "процент не занижен вопросом без эталона");
  assert.equal(stats.unanswered, 0, "вопрос без эталона не попадает в unanswered");
  assert.equal(stats.unresolved, 0, "вопрос без эталона не попадает в «Проверка не завершена»");
  assert.equal(stats.wrong, 0);
  assert.equal(stats.self_assessed, 0, "answer_status=self_check — не то же самое, что grading_source=self_check");
  assert.equal(stats.topics.length, 1);
  assert.deepEqual(
    { total: stats.topics[0].total, correct: stats.topics[0].correct, percent: stats.topics[0].percent },
    { total: 1, correct: 1, percent: 100 },
    "ведомость по темам без вопроса без эталона",
  );
  // Разбор попытки не тронут: сырые результаты отдаются как раньше.
  assert.equal(finished.data.errors.length, 2);
});

test("pack-284: финиш в control — регрессия: обычные вопросы считаются как раньше", async () => {
  const questions = QUESTIONS.filter((row) => row.id === Q_KNOWN);
  const { fetcher, state } = makeFetcher(questions);
  const started = await start(fetcher, "control", 3);
  assert.equal(started.ok, true, JSON.stringify(started));
  const sessionId = started.data.session.id;
  const correct = keysFor(state, Q_KNOWN);
  const saved = await save(fetcher, sessionId, { question_id: Q_KNOWN, answer_text: correct });
  assert.equal(saved.ok, true, JSON.stringify(saved));

  const finished = await finish(fetcher, sessionId);
  assert.equal(finished.ok, true, JSON.stringify(finished));
  assert.equal(finished.data.stats.total, 1);
  assert.equal(finished.data.stats.answered, 1);
  assert.equal(finished.data.stats.percent, 100);
});
