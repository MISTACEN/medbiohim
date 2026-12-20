import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const TEST_ID = "d3100000-0000-4000-8000-000000000001";
const MATCH_ID = "c3100000-0000-4000-8000-000000000001";
const MCQ_ID = "c3100000-0000-4000-8000-000000000002";
const EXPECTED = ["биологическая, социальная, идеальная", "импрессивная, экспрессивная", "сенсорная, кратковременная"];

const AUTH_STUB = `
export async function requireAuth(c, next) {
  c.set("user", { id: "11111111-1111-4111-8111-111111111111" });
  c.set("supabase", globalThis.__MBH_MATCHING_PAYLOAD__.db);
  await next();
}
`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\\.[cm]?[jt]s$/.test(specifier)) {
      try { return nextResolve(`${specifier}.ts`, context); } catch { /* try default resolution */ }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/middleware/auth.ts")) return { format: "module", source: AUTH_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

function makeDb() {
  const questions = [
    {
      id: MATCH_ID, subject_id: null, module_id: null, topic_id: null,
      type: "matching", text: "Сопоставьте пары", answer: EXPECTED.join("|"),
      options: [{ key: "А", label: "Понятие 1" }, { key: "Б", label: "Понятие 2" }, { key: "В", label: "Понятие 3" }],
      explanation: null, media: null, difficulty: null, is_published: true, archived_at: null, topic: null,
    },
    {
      id: MCQ_ID, subject_id: null, module_id: null, topic_id: null,
      type: "mcq", text: "Один ответ", answer: "Альфа",
      options: [{ key: "А", label: "Альфа" }, { key: "Б", label: "Бета" }],
      explanation: null, media: null, difficulty: null, is_published: true, archived_at: null, topic: null,
    },
  ];
  const testRow = { id: TEST_ID, title: "Тест", subject_id: null, is_published: true, archived_at: null };

  function from(name) {
    const filters = {};
    const builder = {
      select() { return builder; },
      eq(column, value) { filters[column] = value; return builder; },
      is(column, value) { filters[column] = value; return builder; },
      order() { return builder; },
      range(start, end) { builder.slice = [start, end]; return builder; },
      limit() { return builder; },
      maybeSingle() {
        return Promise.resolve({ data: name === "tests" && String(filters.id) === TEST_ID ? testRow : null, error: null });
      },
      then(resolve, reject) {
        if (name === "test_questions") {
          const rows = questions
            .filter((question) => question.is_published && question.archived_at == null)
            .map((question, order_index) => ({ test_id: TEST_ID, order_index, question }));
          const [start, end] = builder.slice || [0, rows.length - 1];
          return Promise.resolve({ data: rows.slice(start, end + 1), error: null }).then(resolve, reject);
        }
        return Promise.resolve({ data: [], error: null }).then(resolve, reject);
      },
    };
    return builder;
  }
  return { from };
}

async function getTestDetail() {
  globalThis.__MBH_MATCHING_PAYLOAD__ = { db: makeDb() };
  const { default: tests } = await import("../src/routes/tests.ts");
  const app = new Hono();
  app.route("/api/v1/tests", tests);
  const response = await app.request(`/api/v1/tests/${TEST_ID}`, {}, {});
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return body.data.questions;
}

test("matching payload includes all right values in a repeatable shuffled order", async () => {
  const first = await getTestDetail();
  const second = await getTestDetail();
  const matching = first.find((question) => question.id === MATCH_ID);
  const matchingAgain = second.find((question) => question.id === MATCH_ID);
  assert.ok(Array.isArray(matching.match_right));
  assert.deepEqual([...matching.match_right].sort(), [...EXPECTED].sort());
  assert.deepEqual(matchingAgain.match_right, matching.match_right);
});

test("non-matching payload retains its shape and has no match_right field", async () => {
  const questions = await getTestDetail();
    const mcq = questions.find((question) => question.id === MCQ_ID);
    assert.equal(Object.hasOwn(mcq, "match_right"), false);
    const expectedKeys = [
      "allow_multiple", "body", "closed", "difficulty", "has_answer", "id", "is_closed",
      "media", "module_id", "multi", "option_count", "options", "requires_order", "subject_id", "text",
      "topic_id", "topic_title", "type",
    ];
    assert.deepEqual(Object.keys(mcq).sort(), expectedKeys.sort());
});
