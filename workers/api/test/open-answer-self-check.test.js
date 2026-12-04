/**
 * Открытый ответ: короткий проверяется детерминированно, развёрнутый — только
 * самопроверкой студента.
 *
 * Регрессия, которую закрывает тест: эталон открытого вопроса на 200+ знаков
 * сравнивался с ответом построчно, и любой пересказ «своими словами» получал
 * «не засчитано». Теперь такой вопрос не получает машинного вердикта вообще:
 * он ждёт выбора студента, а без выбора честно остаётся pending — прогресс не
 * считает его ни верным, ни ошибочным.
 *
 * Проверяем настоящий planner.js на фейковом Supabase REST, без сети.
 * Run: node --test test/open-answer-self-check.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  startSupabasePreparation,
  getSupabasePreparation,
  saveSupabasePreparation,
  finishSupabasePreparation,
} from "../../../integrations/cloudflare-api/src/planner.js";
import { classifyOpenAnswer, gradeShortOpenAnswer } from "../../../integrations/cloudflare-api/src/open-answer.js";

const TEST_ID = "11111111-1111-4111-8111-111111111111";
const GROUP_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const SUBJECT_ID = "44444444-4444-4444-8444-444444444444";
const MODULE_ID = "55555555-5555-4555-8555-555555555555";
const TOPIC_ID = "66666666-6666-4666-8666-666666666666";
const Q_SHORT = "00000000-0000-4000-8000-000000000001";
const Q_LONG = "00000000-0000-4000-8000-000000000002";
const Q_CLOSED = "00000000-0000-4000-8000-000000000003";

/** Эталон-абзац: именно такие заполняли в банках физики/математики. */
const LONG_REFERENCE =
  "Потенциал действия начинается с деполяризации мембраны: натриевые каналы открываются, ионы Na+ входят в клетку. " +
  "Затем калиевые каналы открываются, ионы K+ выходят из клетки, и происходит реполяризация мембраны. " +
  "В конце восстанавливается мембранный потенциал покоя за счёт работы Na+/K+-насоса.";

/** Пересказ того же смысла другими словами — верный ответ, но не дословный. */
const PARAPHRASE =
  "Мембрана сначала деполяризуется, потому что внутрь заходят ионы натрия, а потом калий выходит и заряд возвращается насосом.";

const QUESTIONS = [
  {
    id: Q_SHORT,
    subject_id: SUBJECT_ID,
    module_id: MODULE_ID,
    topic_id: TOPIC_ID,
    type: "open",
    text: "Как называется движение воды через полупроницаемую мембрану?",
    answer: "Осмос",
    options: [],
    explanation: null,
    is_published: true,
    created_at: "2026-01-01T00:00:01.000Z",
  },
  {
    id: Q_LONG,
    subject_id: SUBJECT_ID,
    module_id: MODULE_ID,
    topic_id: TOPIC_ID,
    type: "open",
    text: "Опишите фазы потенциала действия.",
    answer: LONG_REFERENCE,
    options: [],
    explanation: null,
    is_published: true,
    created_at: "2026-01-01T00:00:02.000Z",
  },
  {
    id: Q_CLOSED,
    subject_id: SUBJECT_ID,
    module_id: MODULE_ID,
    topic_id: TOPIC_ID,
    type: "single",
    text: "Выберите верный вариант",
    answer: "А",
    options: [{ key: "А", label: "Верный вариант" }, { key: "Б", label: "Неверный вариант" }],
    explanation: null,
    is_published: true,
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
      return response([{ id: TEST_ID, title: "Банк темы", subject_id: SUBJECT_ID, module_id: null, topic_id: null, is_published: true, time_limit_sec: null }]);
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
  const body = { mode: "count", question_limit: 3, experience };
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

function save(fetcher, sessionId, payload) {
  return saveSupabasePreparation(
    authed(`/api/v1/tests/preparation/${sessionId}`, "PATCH", payload),
    env,
    sessionId,
    payload,
    fetcher,
  );
}

function get(fetcher, sessionId) {
  return getSupabasePreparation(authed(`/api/v1/tests/preparation/${sessionId}`, "GET"), env, sessionId, fetcher);
}

function finish(fetcher, sessionId) {
  return finishSupabasePreparation(
    authed(`/api/v1/tests/preparation/${sessionId}/finish`, "POST", {}),
    env,
    sessionId,
    fetcher,
  );
}

test("классификация: короткий термин — автозачёт, абзац — самопроверка", () => {
  assert.equal(classifyOpenAnswer("Осмос"), "short");
  assert.equal(classifyOpenAnswer("  Цис-транс-изомерия (геометрическая, π-диастереомерия)"), "short");
  assert.equal(classifyOpenAnswer("Осмос. Диффузия воды через мембрану."), "extended");
  assert.equal(classifyOpenAnswer(LONG_REFERENCE), "extended");
  assert.equal(classifyOpenAnswer("   "), "none");
});

test("короткий ответ: регистр, ё, пробелы и пунктуация не мешают зачёту", () => {
  assert.equal(gradeShortOpenAnswer("Осмос", "  ОСМОС "), true);
  assert.equal(gradeShortOpenAnswer("Ёмкость мембраны", "емкость мембраны"), true);
  assert.equal(gradeShortOpenAnswer("Цис-транс-изомерия (геометрическая, π-диастереомерия)", "цистрансизомерия"), true);
  // Порог не снижен: другой термин и пересказ не засчитываются.
  assert.equal(gradeShortOpenAnswer("Осмос", "диффузия"), false);
  assert.equal(gradeShortOpenAnswer("Осмос", "движение воды через мембрану"), false);
});

test("prepare: короткий ответ засчитывается автоматически", async () => {
  const { fetcher } = makeFetcher();
  const sessionId = await start(fetcher, "prepare");
  const saved = await save(fetcher, sessionId, { question_id: Q_SHORT, answer_text: "  ОСМОС " });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  const grading = saved.data.grading;
  assert.equal(grading.is_correct, true);
  assert.equal(grading.score, 100);
  assert.equal(grading.grading_status, "deterministic");
  assert.equal(grading.grading_source, "rule_engine");
});

test("prepare: пересказ короткого эталона не засчитывается (порог не снижен)", async () => {
  const { fetcher } = makeFetcher();
  const sessionId = await start(fetcher, "prepare");
  const saved = await save(fetcher, sessionId, { question_id: Q_SHORT, answer_text: "движение воды через мембрану" });
  assert.equal(saved.data.grading.is_correct, false);
});

test("prepare: развёрнутый ответ не получает машинного вердикта и ждёт самопроверки", async () => {
  const { fetcher } = makeFetcher();
  const sessionId = await start(fetcher, "prepare");
  const saved = await save(fetcher, sessionId, { question_id: Q_LONG, answer_text: PARAPHRASE });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  const grading = saved.data.grading;
  // Раньше здесь было is_correct:false и «не засчитано» для верного пересказа.
  assert.equal(grading.is_correct, null, "развёрнутый ответ не оценивается автоматом");
  assert.equal(grading.grading_status, "pending");
  assert.equal(grading.grading_source, "self_check");
  assert.equal(grading.score, null);
  // Эталон показан студенту — иначе самопроверка невозможна.
  assert.equal(grading.answer_display, LONG_REFERENCE);
  assert.equal(grading.answer_kind, "extended");
  assert.ok(Array.isArray(grading.key_terms) && grading.key_terms.length > 0, "подсказка по терминам");
});

test("prepare: выбор «совпало» сохраняется как самопроверка, а не автопроверка", async () => {
  const { fetcher, state } = makeFetcher();
  const sessionId = await start(fetcher, "prepare");
  await save(fetcher, sessionId, { question_id: Q_LONG, answer_text: PARAPHRASE });
  const saved = await save(fetcher, sessionId, {
    question_id: Q_LONG,
    answer_text: PARAPHRASE,
    self_assessment: "matched",
  });
  const grading = saved.data.grading;
  assert.equal(grading.is_correct, true);
  assert.equal(grading.score, 100);
  assert.equal(grading.grading_status, "manual");
  assert.equal(grading.grading_source, "self_check");
  assert.match(String(grading.feedback), /самопроверка/i);
  assert.equal(state.results[0].is_correct, true);
  assert.equal(state.results[0].grading_source, "self_check");
});

test("prepare: «не совпало» — тоже выбор студента, вопрос не остаётся pending", async () => {
  const { fetcher } = makeFetcher();
  const sessionId = await start(fetcher, "prepare");
  const saved = await save(fetcher, sessionId, {
    question_id: Q_LONG,
    answer_text: "что-то совсем не то",
    self_assessment: "not_matched",
  });
  assert.equal(saved.data.grading.is_correct, false);
  assert.equal(saved.data.grading.grading_source, "self_check");
  assert.equal(saved.data.grading.grading_status, "manual");
});

test("без выбора студента вопрос остаётся pending, и прогресс не врёт", async () => {
  const { fetcher } = makeFetcher();
  const sessionId = await start(fetcher, "prepare");
  await save(fetcher, sessionId, { question_id: Q_LONG, answer_text: PARAPHRASE });

  const restored = await get(fetcher, sessionId);
  const answer = restored.data.answers.find((row) => row.question_id === Q_LONG);
  assert.equal(answer.is_correct, null, "вердикта нет — вопрос не засчитан");
  assert.equal(answer.grading_status, "pending");

  const done = await finish(fetcher, sessionId);
  assert.equal(done.ok, true, JSON.stringify(done));
  assert.equal(done.data.stats.correct, 0, "незавершённая самопроверка не идёт в верные");
  assert.equal(done.data.stats.unresolved, 1, "она честно считается неразрешённой");
  assert.equal(done.data.stats.self_assessed, 0);
  assert.equal(done.data.stats.percent, 0);
});

test("control: выбор self_assessment не принимается — вердикт до сдачи не подменяется", async () => {
  const { fetcher, state } = makeFetcher();
  const sessionId = await start(fetcher, "control");
  const saved = await save(fetcher, sessionId, {
    question_id: Q_LONG,
    answer_text: PARAPHRASE,
    self_assessment: "matched",
  });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  // До завершения контрольной клиент не видит вердикта и не может его назначить.
  assert.ok(!("is_correct" in saved.data.grading), JSON.stringify(saved.data.grading));
  const row = state.results.find((item) => item.question_id === Q_LONG);
  assert.equal(row.is_correct, null);
  assert.equal(row.grading_source, "self_check");
});
