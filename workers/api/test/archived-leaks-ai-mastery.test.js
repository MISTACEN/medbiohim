/**
 * pack-321: архивный вопрос не отдаёт эталон/текст в ИИ и очередь отработки,
 * а центр проблем показывает админу признак архивности.
 *
 * Три чтения `questions` без учёта `archived_at`:
 *  - POST /ai/check-answer (routes/ai/chat.ts): `loadQuestionExplanation` брал
 *    `explanation` архивного вопроса и подставлял его эталоном → цитата в ответе ИИ;
 *  - lib/mastery-source.ts: `text` архивного вопроса уходил в `prompt` очереди
 *    отработки (id — из попыток самого пользователя, но формулировка чужая);
 *  - GET /admin-parity/problem-center: админу текст архивного вопроса нужен для
 *    разбора жалоб, поэтому не фильтруем, а отдаём `archived_at`/`is_published`
 *    в `question`, чтобы фронт видел признак архивности.
 *
 * Настоящие Hono, routes/ai/chat.ts, lib/mastery-source.ts,
 * routes/admin-parity/problem-center.ts; подменены middleware/auth,
 * lib/supabase и (для ИИ) routes/ai/helpers/providers.ts — сеть и провайдеры
 * в тестах не вызываются.
 *
 * Run: node --test test/archived-leaks-ai-mastery.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_LEAKS__;
  if (!state.user) {
    return c.json({ ok: false, error: { code: "UNAUTHORIZED", message: "Требуется авторизация" }, requestId: "test" }, 401);
  }
  c.set("user", state.user);
  c.set("supabase", state.db);
  c.set("accessToken", "fake-access-token");
  await next();
}
export async function optionalAuth(c, next) { await requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_LEAKS__.db; }
export function createUserClient() { return globalThis.__MBH_LEAKS__.db; }
export function isConfigured() { return true; }
`;

// Провайдеры ИИ: фиксируем messages (промпт), который получил бы провайдер,
// и возвращаем заранее заданный ответ. Никакой сети.
const PROVIDERS_STUB = `
export async function trackedGeneration(env, messages, requested, temperature, usage) {
  const state = globalThis.__MBH_LEAKS__;
  state.aiCalls.push({ messages, requested, temperature, usage });
  return { text: state.aiReply, provider: "test", model: "test-model" };
}
export async function generate() { throw new Error("generate is not used in tests"); }
export async function generateWithFallback() { throw new Error("generateWithFallback is not used in tests"); }
export const CONVERSATION_PROVIDERS = ["auto"];
export function normalizeConversationProvider() { return "auto"; }
`;

// JSON-корпус ЦНС импортируется без import-атрибута (бандлер Wrangler);
// в тесте RAG-корпус пустой — модуль-источник всё равно настоящий.
const CNS_STUB = `
export function getCnsKnowledgeEntries() { return []; }
export function getCnsKnowledgeIndex() { return {}; }
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* обычный резолвер попробует сам */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/middleware/auth.ts")) return { format: "module", shortCircuit: true, source: AUTH_STUB };
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", shortCircuit: true, source: SUPABASE_STUB };
    if (url.endsWith("/routes/ai/helpers/providers.ts")) return { format: "module", shortCircuit: true, source: PROVIDERS_STUB };
    if (url.endsWith("/knowledge/cns.js")) return { format: "module", shortCircuit: true, source: CNS_STUB };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

const USER_ID = "11111111-1111-4111-8111-111111111111";
const SUBJECT_ID = "22222222-2222-4222-8222-222222222222";
const TOPIC_ID = "66666666-6666-4666-8666-666666666666";
const ATTEMPT_ID = "99999999-9999-4999-8999-999999999999";
const LIVE_ID = "33333333-3333-4333-8333-333333333333";
const ARCHIVED_ID = "44444444-4444-4444-8444-444444444444";
const ARCHIVED_AT = "2026-11-01T00:00:00.000Z";

const LIVE_TEXT = "Живой вопрос про почки";
const ARCHIVED_TEXT = "Архивный вопрос про печень";
const LIVE_EXPLANATION = "В норме почка фильтрует плазму и возвращает в кровь воду и глюкозу полностью.";
const ARCHIVED_EXPLANATION = "Архивный эталон: печень обезвреживает аммиак через цикл мочевины и синтез глутамина.";

/** Колонки select верхнего уровня; вложенность `tests(a,b)` не режется по запятой. */
function splitColumns(columns) {
  const out = [];
  let depth = 0;
  let current = "";
  for (const ch of String(columns || "")) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      out.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) out.push(current.trim());
  return out.map((part) => part.replace(/\(.*\)$/s, "").trim()).filter(Boolean);
}

/** PostgREST-проекция: строка содержит только запрошенные колонки. */
function project(row, columns) {
  if (!row || typeof row !== "object") return row;
  const spec = String(columns || "*").trim();
  if (!spec || spec === "*") return row;
  const out = {};
  for (const key of splitColumns(spec)) {
    if (Object.prototype.hasOwnProperty.call(row, key)) out[key] = row[key];
  }
  return out;
}

/**
 * Фейковая база: PostgREST-семантика eq/in/is(null)/gt, limit, order и
 * проекция select по колонкам. `user_roles` отдаёт вложенный `roles(code)`.
 */
function makeDb(state) {
  return {
    from(table) {
      const query = { table, columns: "*", filters: [], limit: null };
      const matches = (row) => query.filters.every(({ op, column, value }) => {
        const got = row?.[column];
        if (op === "eq") return String(got) === String(value);
        if (op === "in") return value.map(String).includes(String(got));
        if (op === "is") return value === null ? got == null : String(got) === String(value);
        if (op === "gt") return Number(got) > Number(value);
        return true;
      });
      function run() {
        state.queries.push({
          table,
          columns: splitColumns(query.columns),
          filters: query.filters.map(({ op, column, value }) => `${column} ${op} ${JSON.stringify(value)}`),
        });
        if (table === "user_roles") {
          return { data: (state.roles || []).map((code) => ({ roles: { code } })), error: null };
        }
        let out = (state.tables[table] || []).filter(matches).map((row) => project(row, query.columns));
        if (typeof query.limit === "number") out = out.slice(0, query.limit);
        return { data: out, error: null };
      }
      const api = {
        select(columns) { query.columns = String(columns || "*"); return api; },
        eq(column, value) { query.filters.push({ op: "eq", column, value }); return api; },
        in(column, value) { query.filters.push({ op: "in", column, value }); return api; },
        is(column, value) { query.filters.push({ op: "is", column, value }); return api; },
        gt(column, value) { query.filters.push({ op: "gt", column, value }); return api; },
        order() { return api; },
        limit(value) { query.limit = value; return api; },
        maybeSingle() {
          const result = run();
          return Promise.resolve({ data: (result.data || [])[0] ?? null, error: result.error });
        },
        then(onFulfilled, onRejected) {
          return Promise.resolve(run()).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
}

function makeTables() {
  return {
    questions: [
      { id: LIVE_ID, text: LIVE_TEXT, explanation: LIVE_EXPLANATION, subject_id: SUBJECT_ID, topic_id: TOPIC_ID, type: "single", is_published: true, archived_at: null },
      { id: ARCHIVED_ID, text: ARCHIVED_TEXT, explanation: ARCHIVED_EXPLANATION, subject_id: SUBJECT_ID, topic_id: TOPIC_ID, type: "single", is_published: true, archived_at: ARCHIVED_AT },
    ],
    topics: [
      { id: TOPIC_ID, title: "Физиология почек" },
    ],
    test_attempts: [
      {
        id: ATTEMPT_ID,
        user_id: USER_ID,
        test_id: "test-full",
        status: "submitted",
        percent: 50,
        max_score: 2,
        started_at: "2026-12-05T10:00:00.000Z",
        finished_at: "2026-12-05T10:00:00.000Z",
        question_snapshot: [{ id: LIVE_ID }, { id: ARCHIVED_ID }],
        tests: { title: "Полный тест · Физиология почек", subject_id: SUBJECT_ID, topic_id: null },
      },
    ],
    test_answers: [
      { attempt_id: ATTEMPT_ID, question_id: LIVE_ID, is_correct: true, graded_at: "2026-12-05T10:01:00.000Z" },
      { attempt_id: ATTEMPT_ID, question_id: ARCHIVED_ID, is_correct: false, graded_at: "2026-12-05T10:02:00.000Z" },
    ],
    question_reports: [
      { id: "r-live", question_id: LIVE_ID, reporter_user_id: USER_ID, category: "typo", message: "опечатка", status: "new", work_id: null, resolved_by: null, resolved_at: null, created_at: "2026-12-10T10:00:00.000Z" },
      { id: "r-archived", question_id: ARCHIVED_ID, reporter_user_id: USER_ID, category: "wrong_answer", message: "эталон устарел", status: "new", work_id: null, resolved_by: null, resolved_at: null, created_at: "2026-12-11T10:00:00.000Z" },
    ],
    content_work_items: [],
  };
}

function setup({ roles = ["student"] } = {}) {
  const state = {
    queries: [],
    tables: makeTables(),
    roles,
    user: { id: USER_ID, email: "student@example.test" },
    aiCalls: [],
    aiReply: "{}",
    db: null,
  };
  state.db = makeDb(state);
  globalThis.__MBH_LEAKS__ = state;
  return state;
}

const apps = new Map();
async function composeChat() {
  if (!apps.has("chat")) {
    const { default: chat } = await import("../src/routes/ai/chat.ts");
    const app = new Hono();
    app.route("/", chat);
    apps.set("chat", app);
  }
  return apps.get("chat");
}

async function composeProblemCenter() {
  if (!apps.has("problem-center")) {
    const { registerProblemCenter } = await import("../src/routes/admin-parity/problem-center.ts");
    const app = new Hono();
    registerProblemCenter(app);
    apps.set("problem-center", app);
  }
  return apps.get("problem-center");
}

async function request(app, path, { method = "GET", body } = {}) {
  const response = await app.request(
    path,
    {
      method,
      headers: { authorization: "Bearer test-token", ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
    {},
  );
  const text = await response.text();
  let parsed = null;
  if (text) {
    try { parsed = JSON.parse(text); } catch { parsed = text; }
  }
  return { status: response.status, body: parsed, text };
}

test("POST /ai/check-answer: эталон архивного вопроса не уходит в промпт ИИ и ответ", async () => {
  const state = setup();
  state.aiReply = JSON.stringify({
    correct: "Б",
    verdict: "key",
    why: "так написано в эталоне",
    quote: ARCHIVED_EXPLANATION.slice(0, 60),
  });
  const app = await composeChat();
  const result = await request(app, "/check-answer", {
    method: "POST",
    body: { question: "Какой орган обезвреживает аммиак?", key: "А", chosen: "Б", question_id: ARCHIVED_ID },
  });
  assert.equal(result.status, 200, JSON.stringify(result.body));

  const call = state.aiCalls[0];
  assert.ok(call, "ИИ-провайдер был вызван");
  const prompt = call.messages.map((message) => message.content).join("\n");
  assert.equal(prompt.includes(ARCHIVED_EXPLANATION), false, "пояснение архивного вопроса не попало в промпт");
  assert.equal(prompt.includes("Эталон (фрагмент курса)"), false, "архивному вопросу не подставлен блок эталона");
  assert.equal(result.text.includes(ARCHIVED_EXPLANATION), false, "эталон архивного вопроса не ушёл в ответ");
  assert.equal(result.body.data.citation, null, "цитаты из архивного эталона нет");

  const questionsQuery = state.queries.find((query) => query.table === "questions");
  assert.ok(questionsQuery, "чтение вопроса было");
  assert.ok(questionsQuery.columns.includes("archived_at"), `archived_at читается: ${JSON.stringify(questionsQuery.columns)}`);
});

test("POST /ai/check-answer: эталон живого вопроса остаётся эталоном и цитируется", async () => {
  const state = setup();
  state.aiReply = JSON.stringify({
    correct: "А",
    verdict: "key",
    why: "соответствует эталону",
    quote: LIVE_EXPLANATION.slice(0, 60),
  });
  const app = await composeChat();
  const result = await request(app, "/check-answer", {
    method: "POST",
    body: { question: "Что делает почка с глюкозой?", key: "А", chosen: "Б", question_id: LIVE_ID },
  });
  assert.equal(result.status, 200, JSON.stringify(result.body));

  const prompt = state.aiCalls[0].messages.map((message) => message.content).join("\n");
  assert.ok(prompt.includes(LIVE_EXPLANATION), "пояснение живого вопроса доходит до промпта");
  assert.ok(prompt.includes("Эталон (фрагмент курса)"));
  assert.ok(result.body.data.citation, "цитата живого эталона принята");
  assert.equal(result.body.data.citation.quote, LIVE_EXPLANATION.slice(0, 60));
});

test("loadMastery: текст архивного вопроса не попадает в prompt очереди отработки", async () => {
  const state = setup();
  const { loadMastery } = await import("../src/lib/mastery-source.ts");
  const snapshot = await loadMastery(state.db, USER_ID, { now: "2026-12-20T10:00:00.000Z", limit: 50 });

  const archived = snapshot.queue.find((item) => item.question_id === ARCHIVED_ID);
  assert.ok(archived, "слабый вопрос из попытки пользователя остаётся в очереди");
  assert.equal(archived.prompt, null, "prompt архивного вопроса пуст");
  assert.equal(archived.topic_id, TOPIC_ID, "тема архивного вопроса сохраняется для плана");
  assert.equal(JSON.stringify(snapshot).includes(ARCHIVED_TEXT), false, "текст архивного вопроса не ушёл в снимок");

  const live = snapshot.queue.find((item) => item.question_id === LIVE_ID);
  assert.ok(live, "живой вопрос тоже в очереди");
  assert.equal(live.prompt, LIVE_TEXT, "prompt живого вопроса как раньше");

  const questionsQuery = state.queries.find((query) => query.table === "questions");
  assert.ok(questionsQuery, "чтение метаданных вопросов было");
  assert.ok(questionsQuery.columns.includes("archived_at"), `archived_at читается: ${JSON.stringify(questionsQuery.columns)}`);
});

test("GET /problem-center: админ видит текст архивного вопроса и признак archived_at", async () => {
  const state = setup({ roles: ["admin"] });
  const app = await composeProblemCenter();
  const result = await request(app, "/problem-center");
  assert.equal(result.status, 200, JSON.stringify(result.body));

  const problems = result.body.data.problems;
  assert.equal(problems.length, 2, "обе жалобы в выдаче");
  const live = problems.find((problem) => problem.question_id === LIVE_ID);
  const archived = problems.find((problem) => problem.question_id === ARCHIVED_ID);
  assert.ok(live && archived, "обе жалобы на месте");

  assert.equal(live.question.archived_at, null, "у живого вопроса archived_at = null");
  assert.equal(live.question.is_published, true);
  assert.equal(live.question.text, LIVE_TEXT);

  assert.equal(archived.question.archived_at, ARCHIVED_AT, "у архивного вопроса пришёл archived_at");
  assert.equal(archived.question.is_published, true);
  assert.equal(archived.question.text, ARCHIVED_TEXT, "админу текст архивного вопроса нужен для разбора жалобы");

  const questionsQuery = state.queries.find((query) => query.table === "questions");
  assert.ok(questionsQuery, "чтение вопросов было");
  assert.ok(questionsQuery.columns.includes("archived_at"), `archived_at читается: ${JSON.stringify(questionsQuery.columns)}`);
  assert.ok(questionsQuery.columns.includes("is_published"), `is_published читается: ${JSON.stringify(questionsQuery.columns)}`);
});
