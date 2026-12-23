import test from "node:test";
import assert from "node:assert/strict";
import { startSupabasePreparation } from "../src/planner.js";

const env = { SUPABASE_URL: "https://project-id.supabase.co", SUPABASE_ANON_KEY: "public-anon-key-for-test-only" };
const USER_ID = "11111111-1111-4111-8111-111111111111";
const GROUP_ID = "22222222-2222-4222-8222-222222222222";
const TEST_ID = "33333333-3333-4333-8333-333333333333";
const SESSION_ID = "44444444-4444-4444-8444-444444444444";

const qid = (n) => "55555555-5555-4555-8555-" + String(n).padStart(12, "0");

const ARCHIVED_IDS = [qid(1), qid(3)];
const LIVE_IDS = [qid(2), qid(4), qid(5), qid(6)];
// Как в прод-БД: архивные связи занимают позиции в test_questions вперемешку с живыми.
const LINKS = [
  { question_id: qid(1), order_index: 0 },
  { question_id: qid(2), order_index: 1 },
  { question_id: qid(3), order_index: 2 },
  { question_id: qid(4), order_index: 3 },
  { question_id: qid(5), order_index: 4 },
  { question_id: qid(6), order_index: 5 },
];
const LIVE_SET = new Set(LIVE_IDS);

function questionRow(id) {
  return {
    id, subject_id: null, module_id: null, topic_id: null, type: "mcq",
    text: "Вопрос " + id, answer: "A",
    options: [{ label: "A", correct: true }, { label: "B", correct: false }],
    explanation: null, created_at: "2026-10-01T10:00:00Z", answer_status: null,
  };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

function request(body) {
  return new Request("https://worker.example.test/api/v1/tests/" + TEST_ID + "/preparation/start", {
    method: "POST",
    headers: { authorization: "Bearer student-token", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function preparationFetcher(calls = [], { archivedTest = false } = {}) {
  return async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({ path: url.pathname, method: init.method || "GET", params: url.searchParams, body: init.body });
    if (url.pathname === "/auth/v1/user") return json({ id: USER_ID, email: "student@example.test" });
    if (url.pathname === "/rest/v1/group_memberships") {
      return json([{ group_id: GROUP_ID, groups: { id: GROUP_ID, name: "МБХ-201", is_active: true, specialty_slug: "mbh", course_number: 2 } }]);
    }
    if (url.pathname === "/rest/v1/tests") {
      // PostgREST-семантика: строка архивного теста (archived_at не null) не
      // проходит фильтр `archived_at=is.null`. Если планировщик фильтр не задал,
      // архивный тест вернулся бы и подготовка стартовала бы.
      const archivedAt = archivedTest ? "2026-12-01T00:00:00Z" : null;
      const wantsLive = url.searchParams.get("archived_at") === "is.null";
      if (archivedAt && wantsLive) return json([]);
      return json([{ id: TEST_ID, title: "Эмбриология", subject_id: null, module_id: null, topic_id: null, is_published: true, archived_at: archivedAt }]);
    }
    if (url.pathname === "/rest/v1/test_questions") return json(LINKS);
    if (url.pathname === "/rest/v1/questions") {
      assert.equal(url.searchParams.get("is_published"), "eq.true");
      assert.equal(url.searchParams.get("archived_at"), "is.null");
      const raw = url.searchParams.get("id") || "";
      const match = /^in\.\((.*)\)$/.exec(raw);
      const wanted = match ? match[1].split(",").filter(Boolean) : [];
      return json(wanted.filter((id) => LIVE_SET.has(id)).map(questionRow));
    }
    if (url.pathname === "/rest/v1/test_preparation_sessions") {
      if ((init.method || "GET") === "POST") {
        return json([{ id: SESSION_ID, ...JSON.parse(init.body) }], 201);
      }
      return json([]);
    }
    throw new Error("Unexpected endpoint " + url.pathname + " " + (init.method || "GET"));
  };
}

test("preparation range from-to counts positions over the live bank, skipping archived test_questions links", async () => {
  const calls = [];
  const result = await startSupabasePreparation(
    request({ group_id: GROUP_ID, mode: "sequential", from: 1, to: 4 }),
    env, TEST_ID, { group_id: GROUP_ID, mode: "sequential", from: 1, to: 4 },
    preparationFetcher(calls),
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.data.total_questions, 4);
  assert.deepEqual(result.data.question_ids, LIVE_IDS);
  for (const archived of ARCHIVED_IDS) assert.equal(result.data.question_ids.includes(archived), false);
});

test("preparation start asks only for a live test: archived_at=is.null in the tests query", async () => {
  const calls = [];
  const result = await startSupabasePreparation(
    request({ group_id: GROUP_ID, mode: "sequential", from: 1, to: 2 }),
    env, TEST_ID, { group_id: GROUP_ID, mode: "sequential", from: 1, to: 2 },
    preparationFetcher(calls),
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  const testCall = calls.find((call) => call.path === "/rest/v1/tests");
  assert.ok(testCall, "планировщик читает тест");
  assert.equal(testCall.params.get("archived_at"), "is.null");
  assert.equal(testCall.params.get("is_published"), "eq.true");
});

test("archived test (is_published=true, archived_at not null) does not start preparation: 404 NOT_FOUND", async () => {
  const calls = [];
  const result = await startSupabasePreparation(
    request({ group_id: GROUP_ID, mode: "sequential", from: 1, to: 2 }),
    env, TEST_ID, { group_id: GROUP_ID, mode: "sequential", from: 1, to: 2 },
    preparationFetcher(calls, { archivedTest: true }),
  );
  assert.equal(result.ok, false);
  assert.equal(result.status, 404);
  assert.equal(result.code, "NOT_FOUND");
  // Дальше чтения теста подготовка не идёт: ни связи, ни вопросы не читаются.
  assert.deepEqual(calls.map((call) => call.path), ["/auth/v1/user", "/rest/v1/tests"]);
});

test("preparation range from-to keeps live bank order for a later window", async () => {
  const result = await startSupabasePreparation(
    request({ group_id: GROUP_ID, mode: "sequential", from: 3, to: 4 }),
    env, TEST_ID, { group_id: GROUP_ID, mode: "sequential", from: 3, to: 4 },
    preparationFetcher(),
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.data.total_questions, 2);
  assert.deepEqual(result.data.question_ids, [LIVE_IDS[2], LIVE_IDS[3]]);
});
