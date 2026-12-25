import test from "node:test";
import assert from "node:assert/strict";
import { listSupabasePublishedTests } from "../src/supabase-auth.js";

const env = {
  SUPABASE_URL: "https://project-id.supabase.co",
  SUPABASE_ANON_KEY: "public-anon-key-for-test-only",
  MEDBIOHIM_APP_ORIGIN: "https://your-domain.example",
};

const subjectId = "11111111-1111-4111-8111-111111111111";
const testId = "22222222-2222-4222-8222-222222222222";

function makeRequest() {
  return new Request("https://api-shadow.example.test/api/v1/tests", { headers: { authorization: "Bearer user-token" } });
}

function question(id, extra = {}) {
  return { id, is_published: true, archived_at: null, ...extra };
}

function link(questionRow, order) {
  return { test_id: testId, order_index: order, questions: questionRow };
}

function catalogMock(links) {
  return async (url, init) => {
    const parsed = new URL(String(url));
    if (parsed.pathname === "/auth/v1/user") {
      return new Response(JSON.stringify({ id: "user-1", email: "student@example.com" }), { status: 200 });
    }
    assert.equal(init.headers.authorization, "Bearer user-token");
    assert.equal(init.headers.apikey, env.SUPABASE_ANON_KEY);
    if (parsed.pathname === "/rest/v1/group_memberships") return new Response("[]", { status: 200 });
    if (parsed.pathname === "/rest/v1/subjects") {
      return new Response(JSON.stringify([{ id: subjectId, name: "Биохимия", specialty_slug: null, is_active: true }]), { status: 200 });
    }
    if (parsed.pathname === "/rest/v1/tests") {
      return new Response(JSON.stringify([{ id: testId, subject_id: subjectId, title: "Тест", is_published: true, subjects: { name: "Биохимия" } }]), { status: 200 });
    }
    if (parsed.pathname === "/rest/v1/test_questions") {
      const select = String(parsed.searchParams.get("select") || "");
      assert.ok(select.includes("questions!inner("), "link query must embed live questions via inner join: " + select);
      assert.ok(select.includes("is_published"), "embedded question select must request is_published: " + select);
      assert.ok(select.includes("archived_at"), "embedded question select must request archived_at: " + select);
      assert.equal(parsed.searchParams.get("questions.is_published"), "eq.true");
      assert.equal(parsed.searchParams.get("questions.archived_at"), "is.null");
      assert.equal(parsed.searchParams.get("test_id"), "in.(" + testId + ")");
      return new Response(JSON.stringify(links), { status: 200 });
    }
    throw new Error("unexpected path " + parsed.pathname);
  };
}

test("published test catalog counts only live questions (published, not archived)", async () => {
  const links = [
    link(question("q-live-1"), 0),
    link(question("q-draft-1", { is_published: false }), 1),
    link(question("q-live-2"), 2),
    link(question("q-archived-1", { is_published: true, archived_at: "2026-10-01T00:00:00Z" }), 3),
    link(question("q-draft-2", { is_published: false }), 4),
    link(question("q-live-3"), 5),
  ];
  const result = await listSupabasePublishedTests(makeRequest(), env, { limit: "10" }, catalogMock(links));
  assert.equal(result.ok, true);
  assert.equal(result.data.items.length, 1);
  assert.equal(result.data.items[0].id, testId);
  assert.equal(result.data.items[0].questions_count, 3);
});

test("published test catalog reports zero questions for a test with only draft links", async () => {
  const links = [
    link(question("q-draft-1", { is_published: false }), 0),
    link(question("q-draft-2", { is_published: false }), 1),
  ];
  const result = await listSupabasePublishedTests(makeRequest(), env, { limit: "10" }, catalogMock(links));
  assert.equal(result.ok, true);
  assert.equal(result.data.items.length, 1);
  assert.equal(result.data.items[0].questions_count, 0);
});

test("published test catalog ignores archived links even when the question is marked published", async () => {
  const links = [
    link(question("q-archived-1", { is_published: true, archived_at: "2026-10-01T00:00:00Z" }), 0),
    link(question("q-archived-2", { is_published: true, archived_at: "2026-11-01T00:00:00Z" }), 1),
  ];
  const result = await listSupabasePublishedTests(makeRequest(), env, { limit: "10" }, catalogMock(links));
  assert.equal(result.ok, true);
  assert.equal(result.data.items[0].questions_count, 0);
});
