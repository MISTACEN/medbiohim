import test from "node:test";
import assert from "node:assert/strict";
import { getSupabaseTestBankDetail, getSupabaseTestDetail } from "../src/test-attempts.js";

const env = { SUPABASE_URL: "https://project-id.supabase.co", SUPABASE_ANON_KEY: "public-anon-key-for-test-only" };
const groupId = "11111111-1111-4111-8111-111111111111";
const testId = "22222222-2222-4222-8222-222222222222";
const subjectId = "44444444-4444-4444-8444-444444444444";
const liveId = "55555555-5555-4555-8555-555555555555";
const draftId = "66666666-6666-4666-8666-666666666666";
const archivedId = "77777777-7777-4777-8777-777777777777";
const legacyId = "88888888-8888-4888-8888-888888888888";

function makeRequest(path) {
  return new Request("https://worker.example/api/v1" + path, { headers: { authorization: "Bearer user-token" } });
}

function baseMock(handler) {
  return async (url, init) => {
    const parsed = new URL(String(url));
    if (parsed.pathname === "/auth/v1/user") return new Response(JSON.stringify({ id: "user-1", email: "student@example.com" }), { status: 200 });
    assert.equal(init.headers.authorization, "Bearer user-token");
    assert.equal(init.headers.apikey, env.SUPABASE_ANON_KEY);
    return handler(parsed, init);
  };
}

function membershipRow() {
  return [{ group_id: groupId, groups: { id: groupId, name: "МБХ-201", is_active: true, specialty_slug: "mbh", course_number: 2 } }];
}

function questionRow(id, extra = {}) {
  return {
    id, subject_id: subjectId, module_id: null, topic_id: null, type: "mcq",
    text: "Вопрос " + id.slice(0, 4), answer: "A",
    options: [{ label: "A", correct: true }, { label: "B", correct: false }],
    difficulty: 1, archived_at: null, is_published: true, modules: null, topics: null,
    ...extra,
  };
}

function linkRow(question, order) {
  return { test_id: testId, question_id: question?.id ?? null, order_index: order, questions: question };
}

function detailMock(rows) {
  return baseMock((url) => {
    if (url.pathname === "/rest/v1/group_memberships") return new Response(JSON.stringify(membershipRow()), { status: 200 });
    if (url.pathname === "/rest/v1/tests") return new Response(JSON.stringify([{ id: testId, title: "Тест", subject_id: subjectId, is_published: true }]), { status: 200 });
    if (url.pathname === "/rest/v1/subjects") return new Response(JSON.stringify([{ id: subjectId, name: "Биохимия", specialty_slug: "mbh", is_active: true }]), { status: 200 });
    if (url.pathname === "/rest/v1/test_questions") {
      const select = String(url.searchParams.get("select") || "");
      const embedded = select.slice(select.indexOf("questions("));
      assert.ok(embedded.includes("is_published"), "nested question select must request is_published: " + select);
      assert.equal(url.searchParams.get("questions.is_published"), "eq.true");
      return new Response(JSON.stringify(rows), { status: 200 });
    }
    throw new Error("unexpected path " + url.pathname);
  });
}

function mixedRows() {
  return [
    linkRow(questionRow(draftId, { is_published: false, archived_at: null }), 0),
    linkRow(questionRow(archivedId, { is_published: true, archived_at: "2026-10-01T00:00:00Z" }), 1),
    linkRow(questionRow(legacyId, { is_published: undefined, archived_at: null }), 2),
    linkRow(questionRow(liveId, { is_published: true, archived_at: null }), 3),
  ];
}

test("shadow test detail hides unpublished draft, archived and unmarked questions", async () => {
  const result = await getSupabaseTestDetail(
    makeRequest("/tests/" + testId + "?group_id=" + groupId), env, testId, groupId, detailMock(mixedRows()),
  );
  assert.equal(result.ok, true);
  assert.equal(result.data.questions.length, 1);
  assert.equal(result.data.test.questions_count, 1);
  assert.deepEqual(result.data.questions.map((item) => item.id), [liveId]);
  const serialized = JSON.stringify(result.data);
  assert.equal(serialized.includes(draftId), false);
  assert.equal(serialized.includes(archivedId), false);
  assert.equal(serialized.includes(legacyId), false);
  assert.equal("answer" in result.data.questions[0], false);
});

test("shadow bank detail hides draft question and keeps the published one with answers", async () => {
  const result = await getSupabaseTestBankDetail(
    makeRequest("/tests/" + testId + "/bank?group_id=" + groupId), env, testId, groupId, detailMock(mixedRows()),
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.data.questions.map((item) => item.id), [liveId]);
  assert.equal(result.data.questions[0].answer, "A");
  assert.equal(result.data.questions[0].options[0].correct, true);
  const serialized = JSON.stringify(result.data);
  assert.equal(serialized.includes(draftId), false);
  assert.equal(serialized.includes(archivedId), false);
  assert.equal(serialized.includes(legacyId), false);
});

test("shadow test detail and bank detail refuse a test whose only question is a draft", async () => {
  const draftOnly = [linkRow(questionRow(draftId, { is_published: false, archived_at: null }), 0)];
  const detail = await getSupabaseTestDetail(
    makeRequest("/tests/" + testId + "?group_id=" + groupId), env, testId, groupId, detailMock(draftOnly),
  );
  assert.equal(detail.ok, false);
  assert.equal(detail.status, 422);
  assert.equal(detail.code, "NO_QUESTIONS");
  assert.equal(JSON.stringify(detail).includes(draftId), false);

  const bank = await getSupabaseTestBankDetail(
    makeRequest("/tests/" + testId + "/bank?group_id=" + groupId), env, testId, groupId, detailMock(draftOnly),
  );
  assert.equal(bank.ok, false);
  assert.equal(bank.status, 422);
  assert.equal(bank.code, "NO_QUESTIONS");
  assert.equal(JSON.stringify(bank).includes(draftId), false);
});
