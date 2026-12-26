/**
 * pack-335 (ADMIN-OVERVIEW-COUNTS): плитка «Вопросы» без черновиков и
 * content/validate считает только живой банк вопросов.
 *
 * pack-339 (ADMIN-TESTS-TILE): плитка «Тесты» тоже без черновиков
 * (`is_published = true`), а content/validate получил тип замечания
 * `draft_question_in_published_test` — черновой вопрос в опубликованном тесте.
 *
 * 1) GET /admin/overview: COUNT по questions брал `archived_at is null` без
 *    `is_published = true`, поэтому черновики, сцепленные с опубликованными
 *    тестами, попадали в плитку «Вопросы». COUNT по tests считал так же.
 * 2) GET /admin/content/validate: counts[tid] считался по всем связям теста,
 *    поэтому тест, у которого все вопросы черновые/архивные, не попадал в
 *    published_test_without_questions; черновые связи в опубликованных тестах
 *    нигде не показывались — теперь это draft_question_in_published_test.
 *
 * Настоящий Hono, настоящий routes/admin/overview.ts, настоящие middleware/auth
 * и routes/admin/shared.ts; подменён только край lib/supabase.ts.
 *
 * Run: node --test test/admin-overview-draft-counts.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const ADMIN = { id: "22222222-2222-4222-8222-222222222222", email: "admin@example.test" };
const ADMIN_TOKEN = "admin-token";

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_OVERVIEW__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const user = state.tokens[token];
  if (!user) return null;
  return { user, accessToken: token };
}
export function createUserClient(_env, accessToken) {
  return globalThis.__MBH_OVERVIEW__.userDbFor(accessToken);
}
export function createServiceClient() {
  return globalThis.__MBH_OVERVIEW__.serviceDb;
}
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() { return null; }
export function isConfigured() { return true; }
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* fall through to the real resolver */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/**
 * Мини-клиент Supabase: select с `{ count: "exact", head: true }` считает
 * строки после фильтров eq/is, обычный select отдаёт строки (страницами через
 * order + range, как readAll в overview.ts; maybeSingle — первая строка).
 */
function makeDb({ tables, roles = [], kind, state }) {
  function from(table) {
    const query = { table, filters: [], head: false, from: 0, to: null };
    const rows = () => tables[table] || [];
    const matches = (row) => query.filters.every(({ op, column, value }) => {
      if (op === "eq") return String(row?.[column]) === String(value);
      if (op === "is") return value === null ? row?.[column] == null : String(row?.[column]) === String(value);
      return true;
    });
    function execute() {
      state.queries.push({
        kind,
        table,
        head: query.head,
        filters: query.filters.map(({ op, column, value }) => `${column} ${op} ${JSON.stringify(value)}`),
      });
      if (table === "user_roles") return { data: roles.map((code) => ({ roles: { code } })), error: null, count: null };
      const out = rows().filter(matches);
      if (query.head) return { data: null, error: null, count: out.length };
      const sliced = query.to == null ? out : out.slice(query.from, query.to + 1);
      return { data: sliced, error: null, count: out.length };
    }
    const api = {
      select(_columns, options) {
        query.head = Boolean(options?.head);
        return api;
      },
      eq(column, value) { query.filters.push({ op: "eq", column, value }); return api; },
      is(column, value) { query.filters.push({ op: "is", column, value }); return api; },
      order() { return api; },
      limit() { return api; },
      range(lo, hi) { query.from = lo; query.to = hi; return api; },
      maybeSingle() {
        const result = execute();
        return Promise.resolve({ data: (result.data || [])[0] ?? null, error: result.error });
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve(execute()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return { from };
}

const LIVE = (id) => ({ id, is_published: true, archived_at: null });
const DRAFT = (id) => ({ id, is_published: false, archived_at: null });
const ARCHIVED = (id) => ({ id, is_published: true, archived_at: "2026-11-21T00:00:00.000Z" });

function setup(overrides = {}) {
  const tables = {
    groups: [{ id: "g1", is_active: true }],
    subjects: [{ id: "s1", is_active: true }],
    tests: [
      // живой тест: 2 живых вопроса + 3 черновика
      { id: "t1", title: "Живой тест", is_published: true, archived_at: null },
      // опубликованный тест, у которого живых вопросов нет (2 черновика + архивный)
      { id: "t2", title: "Тест из черновиков", is_published: true, archived_at: null },
      // архивный тест — в проверку «без вопросов» не входит
      { id: "t3", title: "Архивный тест", is_published: true, archived_at: "2026-11-20T00:00:00.000Z" },
      // pack-339: черновой неархивный тест — в плитку «Тесты» не входит
      { id: "t4", title: "Черновой тест", is_published: false, archived_at: null },
    ],
    questions: [
      { ...LIVE("q1"), title: "живой 1" },
      { ...LIVE("q2"), title: "живой 2" },
      { ...DRAFT("q3"), title: "черновик 1" },
      { ...DRAFT("q4"), title: "черновик 2" },
      { ...DRAFT("q5"), title: "черновик 3" },
      { ...DRAFT("q6"), title: "черновик 4" },
      { ...DRAFT("q7"), title: "черновик 5" },
      { ...ARCHIVED("q8"), title: "архивный" },
    ],
    test_questions: [
      { test_id: "t1", question_id: "q1" },
      { test_id: "t1", question_id: "q2" },
      { test_id: "t1", question_id: "q3" },
      { test_id: "t1", question_id: "q4" },
      { test_id: "t1", question_id: "q5" },
      { test_id: "t2", question_id: "q6" },
      { test_id: "t2", question_id: "q7" },
      { test_id: "t2", question_id: "q8" },
    ],
    exam_questions: [],
    schedule_entries: [{ id: "se1" }],
    site_content: [
      { key: "site", payload: { title: "MEDBIOHIM" } },
      { key: "announcements", payload: [] },
    ],
    user_preparations: [],
    ...overrides,
  };
  const rolesByToken = { [ADMIN_TOKEN]: ["admin"] };
  const state = {
    tokens: { [ADMIN_TOKEN]: ADMIN },
    queries: [],
  };
  state.userDbFor = (accessToken) =>
    makeDb({ tables, roles: rolesByToken[accessToken] || [], kind: `user:${accessToken}`, state });
  state.serviceDb = makeDb({ tables, roles: ["service_role"], kind: "service", state });
  globalThis.__MBH_OVERVIEW__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { registerOverview } = await import("../src/routes/admin/overview.ts");
    const app = new Hono();
    registerOverview(app);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path, { token } = {}) {
  const app = await compose();
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await app.request(path, { method: "GET", headers }, {});
  const text = await response.text();
  let parsed = null;
  if (text) {
    try { parsed = JSON.parse(text); } catch { parsed = text; }
  }
  return { status: response.status, body: parsed };
}

test("GET /admin/overview: плитка «Вопросы» не считает черновики", async () => {
  const state = setup();
  const result = await request("/overview", { token: ADMIN_TOKEN });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  const counts = result.body.data.counts;
  // 8 вопросов: 2 живых, 5 черновиков, 1 архивный → в плитке только 2.
  assert.equal(counts.questions, 2, "черновики и архив в плитку «Вопросы» не входят");
  // 4 теста: 2 опубликованных живых, 1 черновой (t4) и 1 архивный (t3) → в плитке 2.
  assert.equal(counts.tests, 2, "черновой и архивный тесты в плитку «Тесты» не входят");
  // В запросе счётчика вопросов стоят оба фильтра.
  const questionsQuery = state.queries.find((q) => q.table === "questions" && q.head);
  assert.ok(questionsQuery, "COUNT по questions был");
  assert.deepEqual(questionsQuery.filters, ["archived_at is null", "is_published eq true"]);
});

test("GET /admin/content/validate: тест без живых вопросов попадает в published_test_without_questions", async () => {
  setup();
  const result = await request("/content/validate", { token: ADMIN_TOKEN });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const data = result.body.data;
  assert.equal(data.ok, false, "проверка должна найти проблему");
  const issues = data.issues;
  const orphanish = issues.filter((i) => i.type === "orphan_test_link" || i.type === "orphan_question_link");
  assert.deepEqual(orphanish, [], "ссылки целые — сирот быть не должно");
  const flagged = issues
    .filter((i) => i.type === "published_test_without_questions")
    .map((i) => i.id)
    .sort();
  assert.deepEqual(flagged, ["t2"], "t2 (все вопросы черновые/архивные) — без живых вопросов; t1 — с живыми");
  assert.equal(data.count, issues.length);
});

test("pack-339: плитка «Тесты» не считает черновые тесты", async () => {
  const state = setup();
  const result = await request("/overview", { token: ADMIN_TOKEN });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  const counts = result.body.data.counts;
  // t1, t2 — опубликованные живые; t3 — архивный; t4 — черновой неархивный → 2.
  assert.equal(counts.tests, 2, "черновой тест t4 в плитку «Тесты» не входит");
  const testsQuery = state.queries.find((q) => q.table === "tests" && q.head);
  assert.ok(testsQuery, "COUNT по tests был");
  assert.deepEqual(testsQuery.filters, ["archived_at is null", "is_published eq true"]);
});

test("pack-339: validate находит черновую связь в опубликованном тесте (draft_question_in_published_test)", async () => {
  setup({
    tests: [{ id: "t1", title: "Опубликованный тест", is_published: true, archived_at: null }],
    questions: [
      { ...LIVE("q1"), title: "живой 1" },
      { ...LIVE("q2"), title: "живой 2" },
      { ...DRAFT("q3"), title: "черновик 1" },
    ],
    test_questions: [
      { test_id: "t1", question_id: "q1" },
      { test_id: "t1", question_id: "q2" },
      { test_id: "t1", question_id: "q3" },
    ],
  });
  const result = await request("/content/validate", { token: ADMIN_TOKEN });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const issues = result.body.data.issues;
  const draftIssues = issues.filter((i) => i.type === "draft_question_in_published_test");
  assert.deepEqual(draftIssues, [
    { type: "draft_question_in_published_test", test_id: "t1", title: "Опубликованный тест", draft_links: 1 },
  ], "2 живых + 1 черновая связь → draft_links: 1");
  assert.deepEqual(
    issues.filter((i) => i.type === "published_test_without_questions"),
    [],
    "живые вопросы у теста есть — в published_test_without_questions он не попадает",
  );
  assert.deepEqual(
    issues.filter((i) => i.type === "orphan_test_link" || i.type === "orphan_question_link"),
    [],
    "ссылки целые — сирот быть не должно",
  );
});

test("pack-339: у теста только черновые связи — и published_test_without_questions, и draft_question_in_published_test", async () => {
  setup({
    tests: [{ id: "t2", title: "Тест из черновиков", is_published: true, archived_at: null }],
    questions: [
      { ...DRAFT("q6"), title: "черновик 1" },
      { ...DRAFT("q7"), title: "черновик 2" },
      { ...ARCHIVED("q8"), title: "архивный" },
    ],
    test_questions: [
      { test_id: "t2", question_id: "q6" },
      { test_id: "t2", question_id: "q7" },
      { test_id: "t2", question_id: "q8" },
    ],
  });
  const result = await request("/content/validate", { token: ADMIN_TOKEN });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const issues = result.body.data.issues;
  const noLive = issues.filter((i) => i.type === "published_test_without_questions");
  assert.deepEqual(noLive, [{ type: "published_test_without_questions", id: "t2", title: "Тест из черновиков" }]);
  const draftIssues = issues.filter((i) => i.type === "draft_question_in_published_test");
  assert.deepEqual(draftIssues, [
    { type: "draft_question_in_published_test", test_id: "t2", title: "Тест из черновиков", draft_links: 2 },
  ], "черновые q6, q7 → draft_links: 2; архивный q8 не считается");
});

test("pack-339: validate по умолчанию — draft_links только по черновым живым вопросам опубликованных живых тестов", async () => {
  setup();
  const result = await request("/content/validate", { token: ADMIN_TOKEN });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const issues = result.body.data.issues;
  const draftIssues = issues
    .filter((i) => i.type === "draft_question_in_published_test")
    .map((i) => ({ test_id: i.test_id, draft_links: i.draft_links }))
    .sort((a, b) => a.test_id.localeCompare(b.test_id));
  // t1: q3,q4,q5 — черновые; t2: q6,q7 — черновые, q8 — архивный (не считается);
  // t3 — архивный тест, t4 — черновой тест: оба в тип не входят.
  assert.deepEqual(draftIssues, [
    { test_id: "t1", draft_links: 3 },
    { test_id: "t2", draft_links: 2 },
  ]);
  assert.equal(result.body.data.count, issues.length);
});
