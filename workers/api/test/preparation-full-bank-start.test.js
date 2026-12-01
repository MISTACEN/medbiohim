/**
 * Сквозная проверка режима count=all через настоящий startSupabasePreparation:
 * фейковый Supabase REST (с пагинацией по 1000 строк), реальный код планировщика.
 * Гарантии: попытка собирает ВЕСЬ банк (2300 вопросов, больше страницы PostgREST),
 * порядок детерминирован по темам, снимок несёт topic_title/topic_order_index,
 * группы отдаются без доп. запросов; count=N по-прежнему режет выборку.
 * Run: node --test test/preparation-full-bank-start.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  startSupabasePreparation,
  getSupabasePreparation,
} from "../../../integrations/cloudflare-api/src/planner.js";

const TEST_ID = "11111111-1111-4111-8111-111111111111";
const GROUP_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const PAGE = 1000;

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function response(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    async json() { return data; },
    async text() { return JSON.stringify(data); },
  };
}

function makeBank({ questions = 2300, topics = 5 } = {}) {
  const topicRows = Array.from({ length: topics }, (_, i) => ({
    id: uuid(9000 + i),
    title: `Тема ${String.fromCharCode(65 + i)}`,
    order_index: (i * 7) % topics, // перемешанный порядок тем
    module_id: uuid(8000),
    is_published: true,
    archived_at: null,
  }));
  const questionRows = Array.from({ length: questions }, (_, i) => {
    const topic = topicRows[i % topicRows.length];
    return {
      id: uuid(i + 1),
      subject_id: uuid(7000),
      module_id: topic.module_id,
      topic_id: topic.id,
      type: "open",
      text: `Вопрос ${i + 1}`,
      answer: `Эталон ${i + 1}`,
      options: [],
      explanation: null,
      created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
    };
  });
  const links = questionRows.map((row, i) => ({ question_id: row.id, order_index: i }));
  return { topicRows, questionRows, links };
}

function fakeSupabase(bank) {
  const state = { sessions: [], results: [], pageRequests: [], maxLimit: 0 };
  const byId = new Map(bank.questionRows.map((row) => [String(row.id), row]));

  async function fetcher(input, init = {}) {
    const url = new URL(String(input));
    const params = url.searchParams;
    const method = (init.method || "GET").toUpperCase();
    if (url.pathname === "/auth/v1/user") return response({ id: USER_ID, email: "student@example.test" });

    const table = url.pathname.replace("/rest/v1/", "");
    const limit = Math.max(0, Math.min(PAGE, Number(params.get("limit") || PAGE)));
    const offset = Math.max(0, Number(params.get("offset") || 0));
    state.maxLimit = Math.max(state.maxLimit, Number(params.get("limit") || 0));
    const page = (rows) => response(rows.slice(offset, offset + limit));

    if (table.startsWith("rpc/")) return response({});

    if (table === "group_memberships") {
      return response([{ group_id: GROUP_ID, groups: { id: GROUP_ID, name: "Группа", code: "G-1", course_number: 2, specialty_slug: null, is_active: true } }]);
    }
    if (table === "tests") {
      return response([{ id: TEST_ID, title: "Контрольная", subject_id: uuid(7000), module_id: null, topic_id: null, is_published: true, time_limit_sec: null }]);
    }
    if (table === "test_questions") {
      state.pageRequests.push({ limit, offset });
      return page(bank.links);
    }
    if (table === "questions") {
      const filter = String(params.get("id") || "");
      const ids = filter.startsWith("in.(") ? filter.slice(4, -1).split(",").filter(Boolean) : null;
      const rows = ids ? ids.map((id) => byId.get(id)).filter(Boolean) : bank.questionRows;
      return page(rows);
    }
    if (table === "topics") return page(bank.topicRows);
    if (table === "modules") return response([]);
    if (table === "test_preparation_sessions") {
      if (method === "POST") {
        const created = { id: uuid(5000 + state.sessions.length), ...JSON.parse(init.body) };
        state.sessions.push(created);
        return response([created], 201);
      }
      if (method === "PATCH") return response([]);
      if (method === "DELETE") return response([], 204);
      const idFilter = String(params.get("id") || "");
      if (idFilter.startsWith("eq.")) {
        const found = state.sessions.filter((row) => String(row.id) === idFilter.slice(3));
        return response(found);
      }
      return response([]);
    }
    if (table === "test_preparation_results") return response([]);
    return response([]);
  }

  return { fetcher, state };
}

const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "anon-key" };
const request = (body, path = `/api/v1/tests/${TEST_ID}/preparation/start`) =>
  new Request("https://app.example" + path, {
    method: "POST",
    headers: { authorization: "Bearer test-token", "content-type": "application/json" },
    body: JSON.stringify(body),
  });

test("count=all: попытка собирает весь банк через страницы и группирует по темам", async () => {
  const bank = makeBank();
  const { fetcher, state } = fakeSupabase(bank);
  const result = await startSupabasePreparation(request({ mode: "count", count: "all", experience: "solve" }), env, TEST_ID, { mode: "count", count: "all", experience: "solve" }, fetcher);

  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.status, 201);
  const { session, question_ids: ids, groups, total_questions: total } = result.data;
  assert.equal(ids.length, 2300);
  assert.equal(total, 2300);
  assert.equal(session.question_limit, null, "полный проход не должен хранить обрезку до 30");
  assert.equal(session.mode, "count");

  // Порядок: тема с меньшим order_index идёт первой, внутри — created_at.
  const orderedTopics = [...bank.topicRows].sort((a, b) => a.order_index - b.order_index || a.title.localeCompare(b.title, "ru"));
  const firstTopic = orderedTopics[0];
  const expectedFirst = bank.questionRows
    .filter((row) => row.topic_id === firstTopic.id)
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
    .map((row) => row.id);
  assert.deepEqual(ids.slice(0, expectedFirst.length), expectedFirst);
  assert.equal(ids.length, bank.questionRows.length);
  assert.equal(new Set(ids).size, ids.length, "в полном проходе не должно быть дублей");

  // Ни один вопрос не потерялся на границе страницы 1000.
  const tail = ids.slice(1000);
  assert.equal(tail.length, 1300);
  assert.ok(tail.every((id) => bank.questionRows.some((row) => row.id === id)));

  // Группы: по теме на группу, покрытие полное, порядок тем сохранён.
  assert.equal(groups.length, bank.topicRows.length);
  assert.deepEqual(groups.map((group) => group.topic_id), orderedTopics.map((topic) => topic.id));
  assert.equal(groups.flatMap((group) => group.question_ids).length, 2300);
  assert.ok(groups.every((group) => group.title && group.question_ids.length > 0));

  // Снимок несёт данные темы — клиенту не нужен отдельный запрос topics.
  // (В ответе снимок скрыт, поэтому смотрим сохранённую сессию.)
  const snapshot = state.sessions[0].question_snapshot;
  assert.equal(snapshot.length, 2300);
  assert.ok(snapshot.every((row) => row.topic_title && Number.isInteger(row.topic_order_index)));

  // Чтение шло страницами ≤1000, а не одним запросом.
  assert.ok(state.pageRequests.length >= 3, "страницы не запрашивались: " + JSON.stringify(state.pageRequests));
  assert.ok(state.maxLimit <= PAGE);
});

test("count=30: прежняя выборка — ровно 30 уникальных вопросов", async () => {
  const bank = makeBank();
  const { fetcher } = fakeSupabase(bank);
  const result = await startSupabasePreparation(request({ mode: "count", question_limit: 30 }), env, TEST_ID, { mode: "count", question_limit: 30 }, fetcher);
  assert.equal(result.ok, true, JSON.stringify(result));
  const ids = result.data.question_ids;
  assert.equal(ids.length, 30);
  assert.equal(new Set(ids).size, 30);
  assert.equal(result.data.session.question_limit, 30);
});

test("question_limit=all и mode=all — тоже полный проход", async () => {
  for (const body of [{ mode: "count", question_limit: "all" }, { mode: "all" }, { mode: "count", question_limit: 0 }]) {
    const bank = makeBank();
    const { fetcher } = fakeSupabase(bank);
    const result = await startSupabasePreparation(request(body), env, TEST_ID, body, fetcher);
    assert.equal(result.ok, true, JSON.stringify(body) + " -> " + JSON.stringify(result));
    assert.equal(result.data.question_ids.length, 2300, JSON.stringify(body));
  }
});

test("GET попытки отдаёт группы и topic_title без дополнительных запросов", async () => {
  const bank = makeBank({ questions: 120 });
  const { fetcher } = fakeSupabase(bank);
  const started = await startSupabasePreparation(request({ mode: "count", count: "all" }), env, TEST_ID, { mode: "count", count: "all" }, fetcher);
  assert.equal(started.ok, true, JSON.stringify(started));
  const sessionId = started.data.session.id;

  const got = await getSupabasePreparation(
    new Request(`https://app.example/api/v1/preparation/${sessionId}`, { headers: { authorization: "Bearer test-token" } }),
    env,
    sessionId,
    fetcher,
  );
  assert.equal(got.ok, true, JSON.stringify(got));
  assert.equal(got.data.total_questions, 120);
  assert.equal(got.data.questions.length, 120);
  assert.ok(got.data.questions.every((question) => question.topic_id && question.topic_title));
  assert.ok(got.data.groups.length >= 2);
  assert.equal(got.data.groups.flatMap((group) => group.question_ids).length, 120);
  // Эталон не утекает до завершения попытки.
  assert.ok(got.data.questions.every((question) => question.answer === undefined));
});
