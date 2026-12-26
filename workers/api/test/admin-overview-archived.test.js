/**
 * pack-315: сводка админки считает только живой банк.
 *
 * GET /admin/overview брал COUNT(*) по tests и questions без учёта
 * archived_at, поэтому плитки «Тесты»/«Вопросы» включали архив. Теперь в
 * запросах счётчиков стоит `archived_at is null`, и архивные строки в числа не
 * входят.
 *
 * pack-339: плитка «Тесты» дополнительно отсеивает черновики —
 * `is_published = true` рядом с `archived_at is null` (как у «Вопросов»).
 *
 * Настоящий Hono, настоящий routes/admin/overview.ts, настоящие middleware/auth
 * и routes/admin/shared.ts; подменён только край lib/supabase.ts.
 *
 * Run: node --test test/admin-overview-archived.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const ADMIN = { id: "22222222-2222-4222-8222-222222222222", email: "admin@example.test" };
const STUDENT = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.test" };
const ADMIN_TOKEN = "admin-token";
const STUDENT_TOKEN = "student-token";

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
 * строки после фильтров eq/is, обычный select отдаёт строки (maybeSingle).
 */
function makeDb({ tables, roles = [], kind, state }) {
  function from(table) {
    const query = { table, filters: [], head: false };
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
      return { data: out, error: null, count: out.length };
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

function setup() {
  const tables = {
    groups: [
      { id: "g1", is_active: true },
      { id: "g2", is_active: true },
      { id: "g3", is_active: false },
    ],
    subjects: [
      { id: "s1", is_active: true },
      { id: "s2", is_active: true },
    ],
    tests: [
      // pack-339: плитка «Тесты» считает только опубликованные живые (is_published=true, archived_at is null).
      { id: "t1", archived_at: null, is_published: true },
      { id: "t2", archived_at: null, is_published: true },
      { id: "t3", archived_at: "2026-11-20T00:00:00.000Z", is_published: true },
    ],
    questions: [
      { id: "q1", archived_at: null, is_published: true },
      { id: "q2", archived_at: null, is_published: true },
      { id: "q3", archived_at: null, is_published: true },
      { id: "q4", archived_at: "2026-11-21T00:00:00.000Z", is_published: true },
      { id: "q5", archived_at: "2026-11-22T00:00:00.000Z", is_published: true },
    ],
    schedule_entries: [{ id: "se1" }, { id: "se2" }, { id: "se3" }, { id: "se4" }],
    site_content: [
      { key: "site", payload: { title: "MEDBIOHIM" } },
      { key: "announcements", payload: [{ id: "a1" }] },
    ],
    user_preparations: [{ id: "up1", submission_status: "pending" }],
  };
  const rolesByToken = {
    [ADMIN_TOKEN]: ["admin"],
    [STUDENT_TOKEN]: ["student"],
  };
  const state = {
    tokens: { [ADMIN_TOKEN]: ADMIN, [STUDENT_TOKEN]: STUDENT },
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

test("GET /admin/overview: счётчики tests и questions не включают архивные", async () => {
  const state = setup();
  const result = await request("/overview", { token: ADMIN_TOKEN });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.ok, true);
  const counts = result.body.data.counts;
  assert.equal(counts.tests, 2, "3 теста, один архивный → 2");
  assert.equal(counts.questions, 3, "5 вопросов, два архивных → 3");
  // Остальные счётчики не изменились.
  assert.equal(counts.groups, 2);
  assert.equal(counts.subjects, 2);
  assert.equal(counts.schedule, 4);
  assert.equal(counts.announcements, 1);
  assert.equal(counts.atlas_submissions, 1);
  // Фильтр архива стоит именно в запросах счётчиков.
  const testsQuery = state.queries.find((q) => q.table === "tests" && q.head);
  assert.ok(testsQuery, "COUNT по tests был");
  // pack-339: к фильтру архива добавлен отсев черновиков — плитка «Тесты» считает только живые опубликованные.
  assert.deepEqual(testsQuery.filters, ["archived_at is null", "is_published eq true"]);
  const questionsQuery = state.queries.find((q) => q.table === "questions" && q.head);
  assert.ok(questionsQuery, "COUNT по questions был");
  // pack-335: к фильтру архива добавлен отсев черновиков — плитка «Вопросы» считает только живые.
  assert.deepEqual(questionsQuery.filters, ["archived_at is null", "is_published eq true"]);
});

test("GET /admin/overview: не-админу сводка не показывается (403)", async () => {
  setup();
  const result = await request("/overview", { token: STUDENT_TOKEN });
  assert.equal(result.status, 403);
  assert.equal(result.body.ok, false);
  assert.equal(result.body.error.code, "FORBIDDEN");
});
