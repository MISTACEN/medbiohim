/**
 * SEC-002: после снятия колоночных грантов у `authenticated` sensitive-чтения
 * `questions`/`exam_questions` (answer/options/explanation/…) должны идти через
 * service-клиент. Проверяем:
 *  - GET /exam-questions и /exam-questions/export (answer из exam_questions);
 *  - POST /tickets/generate (answer из exam_questions);
 *  - GET/POST/PUT /admin/questions (select * по exam_questions);
 *  - GET /admin/content/validate (answer из exam_questions);
 *  - POST /ai/check-answer (explanation из questions) — статически, фильтр
 *    is_published/archived_at остаётся в запросе service-клиента;
 *  - legacy planner старта подготовки (rowsAll/rowsByIds questions) — реальный
 *    запрос к фейковому Supabase REST идёт с service-role bearer/apikey.
 *
 * Настоящие Hono и маршруты; подменены middleware/auth и lib/supabase.
 * Фейковый user-клиент, как прод после миграции, отвечает permission denied на
 * sensitive-колонки questions/exam_questions (и select *).
 *
 * Run: node --test test/sec002-sensitive-reads.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { Hono } from "hono";
import { startSupabasePreparation } from "../src/lib/legacy-ports/planner.js";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const BANK_ID = "22222222-2222-4222-8222-222222222222";
const EXAM_ID = "33333333-3333-4333-8333-333333333333";
const TEST_ID = "44444444-4444-4444-8444-444444444444";
const SUBJECT_ID = "55555555-5555-4555-8555-555555555555";
const TOPIC_ID = "66666666-6666-4666-8666-666666666666";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_SEC002__;
  c.set("user", state.user);
  c.set("accessToken", "test-token");
  c.set("supabase", state.userDb);
  await next();
}
export async function requireAdmin(c, next) { await requireAuth(c, next); }
export async function optionalAuth(c, next) { await requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_SEC002__.serviceDb; }
export function createUserClient() { return globalThis.__MBH_SEC002__.userDb; }
export async function verifyBearerUser() { return null; }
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
    if (url.endsWith("/middleware/auth.ts")) return { format: "module", source: AUTH_STUB, shortCircuit: true };
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

const source = (path) => readFile(new URL(path, import.meta.url), "utf8");

const SENSITIVE_COLUMNS = ["answer", "options", "explanation", "answer_pattern", "solution_steps"];

function hasSensitiveColumn(columns) {
  const spec = String(columns || "").trim();
  if (!spec || spec === "*") return true;
  return spec.split(",").map((part) => part.trim().split(/\s|\(/)[0]).some((column) => SENSITIVE_COLUMNS.includes(column));
}

function project(row, columns) {
  const spec = String(columns || "*").trim();
  if (!spec || spec === "*") return row;
  const out = {};
  for (const part of spec.split(",")) {
    const column = part.trim().split(/\s|\(/)[0];
    if (column && Object.prototype.hasOwnProperty.call(row, column)) out[column] = row[column];
  }
  return out;
}

function makeDb(state, kind) {
  function from(table) {
    const query = { table, op: "select", columns: "*", filters: [], head: false, range: null, limit: null, payload: null };
    const matches = (row) => query.filters.every(({ op, column, value }) => {
      if (op === "eq") return String(row?.[column]) === String(value);
      if (op === "is") return value === null ? row?.[column] == null : String(row?.[column]) === String(value);
      if (op === "ilike") return String(row?.[column] ?? "").toLowerCase().includes(String(value).replace(/%/g, "").toLowerCase());
      if (op === "in") return value.map(String).includes(String(row?.[column]));
      return true;
    });
    function deny() {
      if (kind !== "user") return false;
      if (table !== "questions" && table !== "exam_questions") return false;
      return hasSensitiveColumn(query.columns);
    }
    function run() {
      state.queries.push({
        kind,
        table,
        op: query.op,
        columns: query.columns,
        head: query.head,
        filters: query.filters.map(({ op, column, value }) => `${column} ${op} ${JSON.stringify(value)}`),
      });
      if (deny()) {
        state.denied.push({ kind, table, op: query.op, columns: query.columns });
        return {
          data: null,
          error: { code: "42501", message: `permission denied for table ${table}` },
          count: null,
        };
      }
      if (table === "user_roles" && query.op === "select") {
        return { data: state.roles.map((code) => ({ roles: { code } })), error: null, count: state.roles.length };
      }
      if (query.op === "insert") {
        const row = { id: EXAM_ID, created_at: new Date().toISOString(), ...query.payload };
        state.tables[table] = [...(state.tables[table] || []), row];
        return { data: [project(row, query.columns)], error: null, count: 1 };
      }
      if (query.op === "update") {
        const updated = [];
        for (const row of state.tables[table] || []) {
          if (matches(row)) {
            Object.assign(row, query.payload);
            updated.push(project(row, query.columns));
          }
        }
        return { data: updated, error: null, count: updated.length };
      }
      let rows = (state.tables[table] || []).filter(matches);
      const total = rows.length;
      if (query.range) rows = rows.slice(query.range[0], query.range[1] + 1);
      if (query.limit != null) rows = rows.slice(0, query.limit);
      const data = rows.map((row) => project(row, query.columns));
      if (query.head) return { data: null, error: null, count: total };
      return { data, error: null, count: total };
    }
    const api = {
      select(columns = "*", options = {}) {
        query.columns = columns;
        if (options.head) query.head = true;
        return api;
      },
      insert(payload) { query.op = "insert"; query.payload = payload; return api; },
      update(payload) { query.op = "update"; query.payload = payload; return api; },
      delete() { query.op = "delete"; return api; },
      eq(column, value) { query.filters.push({ op: "eq", column, value }); return api; },
      is(column, value) { query.filters.push({ op: "is", column, value }); return api; },
      ilike(column, value) { query.filters.push({ op: "ilike", column, value }); return api; },
      in(column, value) { query.filters.push({ op: "in", column, value }); return api; },
      order() { return api; },
      range(from, to) { query.range = [from, to]; return api; },
      limit(value) { query.limit = value; return api; },
      maybeSingle() {
        const result = run();
        return Promise.resolve({ data: (result.data || [])[0] ?? null, error: result.error, count: result.count });
      },
      single() {
        const result = run();
        return Promise.resolve({ data: (result.data || [])[0] ?? null, error: result.error, count: result.count });
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve(run()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return { from };
}

function setup() {
  const tables = {
    ticket_banks: [{
      id: BANK_ID,
      subject_id: SUBJECT_ID,
      subject_name: "Физиология",
      subject_slug: "physiology",
      title: "Банк билетов",
      mode: null,
    }],
    exam_questions: [{
      id: EXAM_ID,
      subject_id: SUBJECT_ID,
      subject_name: "Физиология",
      subject_slug: "physiology",
      topic: "Тема 1",
      text: "Какой орган фильтрует плазму?",
      answer: "Почка",
      type: "open",
      source: "manual",
      kind: "ticket",
      for_exam: true,
      for_ticket: true,
      is_published: true,
      sort_order: 1,
      created_at: "2026-12-01T00:00:00.000Z",
    }],
    tests: [{ id: TEST_ID, title: "Тест", is_published: true, archived_at: null }],
    questions: [{ id: "77777777-7777-4777-8777-777777777777", is_published: true, archived_at: null }],
    test_questions: [{ test_id: TEST_ID, question_id: "77777777-7777-4777-8777-777777777777" }],
  };
  const state = {
    user: { id: USER_ID, email: "admin@example.test" },
    roles: ["admin"],
    tables,
    queries: [],
    denied: [],
    userDb: null,
    serviceDb: null,
  };
  state.userDb = makeDb(state, "user");
  state.serviceDb = makeDb(state, "service");
  globalThis.__MBH_SEC002__ = state;
  return state;
}

let examAppPromise = null;
async function examApp() {
  if (!examAppPromise) {
    const { default: route } = await import("../src/routes/exam-questions.ts");
    const app = new Hono();
    app.route("/", route);
    examAppPromise = Promise.resolve(app);
  }
  return examAppPromise;
}

let ticketsAppPromise = null;
async function ticketsApp() {
  if (!ticketsAppPromise) {
    const { default: route } = await import("../src/routes/tickets.ts");
    const app = new Hono();
    app.route("/", route);
    ticketsAppPromise = Promise.resolve(app);
  }
  return ticketsAppPromise;
}

let adminAppPromise = null;
async function adminApp() {
  if (!adminAppPromise) {
    const [{ registerQuestions }, { registerOverview }] = await Promise.all([
      import("../src/routes/admin/questions.ts"),
      import("../src/routes/admin/overview.ts"),
    ]);
    const app = new Hono();
    registerQuestions(app);
    registerOverview(app);
    adminAppPromise = Promise.resolve(app);
  }
  return adminAppPromise;
}

async function json(response) {
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

test("GET /exam-questions и /export читают answer через service-клиент", async () => {
  const state = setup();
  const app = await examApp();

  const listRes = await app.request("/?subject=physiology", {}, {});
  assert.equal(listRes.status, 200);
  const list = await json(listRes);
  assert.equal(list.data.items[0].answer, "Почка");
  assert.equal(list.data.items[0].has_answer, true);

  const exportRes = await app.request("/export?subject=physiology", {}, {});
  assert.equal(exportRes.status, 200);
  const exported = await json(exportRes);
  assert.equal(exported.data.groups[0].items[0].answer, "Почка");

  assert.equal(state.denied.length, 0, `user-клиент не должен читать sensitive-колонки: ${JSON.stringify(state.denied)}`);
  const userExamQueries = state.queries.filter((query) => query.kind === "user" && query.table === "exam_questions");
  assert.equal(userExamQueries.length, 0, "exam_questions читается только service-клиентом");
  assert.ok(state.queries.some((query) => query.kind === "service" && query.table === "exam_questions"));
});

test("POST /tickets/generate берёт answer из exam_questions service-клиентом", async () => {
  const state = setup();
  const app = await ticketsApp();
  const res = await app.request("/generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ bank_id: BANK_ID, count: 1, mode: "practice" }),
  }, {});
  assert.equal(res.status, 200, await res.clone().text());
  const payload = await json(res);
  assert.equal(payload.data.questions[0].answer, "Почка");

  assert.equal(state.denied.length, 0);
  assert.equal(state.queries.filter((query) => query.kind === "user" && query.table === "exam_questions").length, 0);
  assert.ok(state.queries.some((query) => query.kind === "user" && query.table === "ticket_banks"), "банк читается прежним клиентом");
  assert.ok(state.queries.some((query) => query.kind === "service" && query.table === "exam_questions"));
});

test("admin /questions GET/POST/PUT ходят в exam_questions service-клиентом", async () => {
  const state = setup();
  const app = await adminApp();

  const listRes = await app.request("/questions?subject_slug=physiology", {}, {});
  assert.equal(listRes.status, 200);
  const list = await json(listRes);
  assert.equal(list.data.items[0].answer, "Почка");

  const createRes = await app.request("/questions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "Новый вопрос", subject_slug: "physiology", answer: "Эталон" }),
  }, {});
  assert.equal(createRes.status, 201);
  const created = await json(createRes);
  assert.equal(created.data.question.answer, "Эталон");

  const updateRes = await app.request(`/questions/${EXAM_ID}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "Обновлённый вопрос" }),
  }, {});
  assert.equal(updateRes.status, 200);
  const updated = await json(updateRes);
  assert.equal(updated.data.question.text, "Обновлённый вопрос");

  assert.equal(state.denied.length, 0, `user-клиент не должен читать exam_questions: ${JSON.stringify(state.denied)}`);
  assert.equal(state.queries.filter((query) => query.kind === "user" && query.table === "exam_questions").length, 0);
  assert.ok(state.queries.some((query) => query.kind === "service" && query.table === "exam_questions"));
});

test("GET /admin/content/validate читает exam_questions.answer service-клиентом", async () => {
  const state = setup();
  const app = await adminApp();
  const res = await app.request("/content/validate", {}, {});
  assert.equal(res.status, 200);
  const payload = await json(res);
  assert.equal(payload.data.ok, true, JSON.stringify(payload));

  assert.equal(state.denied.length, 0);
  assert.equal(state.queries.filter((query) => query.kind === "user" && query.table === "exam_questions").length, 0);
  const examQuery = state.queries.find((query) => query.kind === "service" && query.table === "exam_questions");
  assert.ok(examQuery, "exam_questions читается service-клиентом");
  assert.match(examQuery.columns, /\banswer\b/);
});

test("POST /ai/check-answer: explanation читается service-клиентом с фильтром публикации/архива", async () => {
  const chat = await source("../src/routes/ai/chat.ts");
  assert.match(chat, /loadQuestionExplanation\(createServiceClient\(c\.env\) \?\? c\.get\("supabase"\), questionId\)/);
  assert.doesNotMatch(chat, /loadQuestionExplanation\(c\.get\("supabase"\), questionId\)/);
  // Тот же WHERE остаётся в запросе: service-клиент не должен отдавать эталон
  // черновика/архива только за счёт обхода RLS.
  assert.match(chat, /\.eq\("id", questionId\)\s*\.eq\("is_published", true\)\s*\.is\("archived_at", null\)/);
});

test("legacy planner: sensitive-чтение questions идёт с service-role ключом", async () => {
  const response = (data, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    async json() { return data; },
    async text() { return JSON.stringify(data); },
  });
  const calls = [];
  const questionRow = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    subject_id: SUBJECT_ID,
    module_id: null,
    topic_id: TOPIC_ID,
    type: "open",
    text: "Вопрос",
    answer: "Эталон",
    options: [],
    explanation: "Пояснение",
    media: [],
    is_published: true,
    archived_at: null,
    created_at: "2026-12-01T00:00:00.000Z",
  };
  const fetcher = async (input, init = {}) => {
    const url = new URL(String(input));
    const headers = init.headers || {};
    if (url.pathname === "/auth/v1/user") return response({ id: USER_ID, email: "student@example.test" });
    if (url.pathname === "/rest/v1/group_memberships") {
      return response([{ group_id: TOPIC_ID, groups: { id: TOPIC_ID, name: "Группа", code: "G-1", course_number: 2, specialty_slug: null, is_active: true } }]);
    }
    if (url.pathname === "/rest/v1/tests") {
      return response([{ id: TEST_ID, title: "Тест", subject_id: SUBJECT_ID, module_id: null, topic_id: TOPIC_ID, is_published: true }]);
    }
    if (url.pathname === "/rest/v1/test_questions") {
      return response([{ test_id: TEST_ID, question_id: questionRow.id, order_index: 0 }]);
    }
    if (url.pathname === "/rest/v1/questions") {
      const select = String(url.searchParams.get("select") || "");
      calls.push({ select, authorization: headers.authorization, apikey: headers.apikey });
      if (hasSensitiveColumn(select) && headers.authorization !== "Bearer service-key") {
        return response({ code: "42501", message: "permission denied for table questions" }, 403);
      }
      const idFilter = String(url.searchParams.get("id") || "");
      const idMatch = /^in\.\((.+)\)$/.exec(idFilter);
      if (idMatch && !idMatch[1].split(",").includes(questionRow.id)) return response([]);
      const isListOfIds = select.trim() === "id" || !hasSensitiveColumn(select);
      return response(isListOfIds ? [{ id: questionRow.id }] : [questionRow]);
    }
    if (url.pathname === "/rest/v1/test_preparation_sessions") {
      if ((init.method || "GET").toUpperCase() === "POST") {
        return response([{ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", ...JSON.parse(init.body) }], 201);
      }
      return response([]);
    }
    if (url.pathname.startsWith("/rest/v1/rpc/")) return response({});
    return response([]);
  };
  const env = {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
  };
  const request = new Request(`https://app.example/api/v1/tests/${TEST_ID}/preparation/start`, {
    method: "POST",
    headers: { authorization: "Bearer user-token", "content-type": "application/json" },
    body: JSON.stringify({ mode: "count", count: "all", experience: "prepare" }),
  });
  const result = await startSupabasePreparation(request, env, TEST_ID, { mode: "count", count: "all", experience: "prepare" }, fetcher);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.data.question_ids.includes(questionRow.id), true);

  const sensitiveCall = calls.find((call) => hasSensitiveColumn(call.select));
  assert.ok(sensitiveCall, "sensitive-чтение questions было");
  assert.equal(sensitiveCall.authorization, "Bearer service-key");
  assert.equal(sensitiveCall.apikey, "service-key");
});
