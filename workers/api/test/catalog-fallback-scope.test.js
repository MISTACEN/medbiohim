/**
 * CATALOG-FALLBACK-LIVE: фолбэк `questions_count` по теме/модулю в каталоге
 * тестов нужен только банкам из методичек, у которых связей `test_questions`
 * нет ВООБЩЕ.
 *
 * Если у теста связи есть, но все они ведут на черновые/архивные вопросы
 * (живых 0), карточка каталога должна показывать честный 0 — ровно столько же
 * вопросов отдаст `GET /tests/:id` (`questions: []`). До правки фолбэк по теме
 * срабатывал и на таком тесте, подменяя 0 числом вопросов темы.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.com" };

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_CATALOG_FALLBACK__;
  c.set("user", state.user);
  c.set("accessToken", "fake-access-token");
  c.set("supabase", state.db);
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* fall through */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/middleware/auth.ts")) {
      return { format: "module", source: AUTH_STUB, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/* --------------------------- фейковый Supabase --------------------------- */

const at = (row, path) => path.split(".").reduce((acc, key) => (acc == null ? acc : acc[key]), row);

function parseOr(expr) {
  const groups = [];
  const re = /([a-z_]+)\.in\.\(([^)]*)\)/g;
  let match;
  while ((match = re.exec(expr))) {
    groups.push({ column: match[1], values: match[2].split(",").filter(Boolean) });
  }
  return groups;
}

function makeDb(tables = {}) {
  const state = { user: USER, queries: [], calls: [] };

  const table = (name) => {
    const equals = {};
    const nulls = {};
    const orders = [];
    let inFilter = null;
    let orGroups = [];
    let from = null;
    let to = null;
    let limit = null;
    let head = false;
    let countMode = false;

    const builder = {
      select(_columns, options = {}) {
        if (options.count) countMode = true;
        if (options.head) head = true;
        return builder;
      },
      eq(column, value) { equals[column] = value; return builder; },
      is(column, value) { nulls[column] = value; return builder; },
      in(column, values) { inFilter = { column, values }; return builder; },
      or(expr) { orGroups = parseOr(expr); return builder; },
      order(column, options = {}) { orders.push([column, options]); return builder; },
      limit(value) { limit = value; return builder; },
      range(start, end) { from = start; to = end; return builder; },
      maybeSingle() { return execute().then((result) => ({ ...result, data: result.data?.[0] ?? null })); },
      then(resolve, reject) {
        return execute().then(resolve, reject);
      },
      get [Symbol.toStringTag]() { return "FakeQuery"; },
    };

    function rowsMatching() {
      const cfg = tables[name] || { rows: [] };
      const rows = (cfg.rows || []).filter((row) => {
        for (const [column, value] of Object.entries(equals)) {
          const actual = at(row, column);
          if (actual === undefined) return false;
          if (String(actual) !== String(value)) return false;
        }
        for (const column of Object.keys(nulls)) {
          const actual = at(row, column);
          if (actual !== null && actual !== undefined) return false;
        }
        if (inFilter && !inFilter.values.some((value) => String(at(row, inFilter.column)) === String(value))) return false;
        if (orGroups.length && !orGroups.some((group) => group.values.some((value) => String(at(row, group.column)) === String(value)))) return false;
        return true;
      });
      if (!orders.length) return rows;
      return [...rows].sort((left, right) => {
        for (const [column, options] of orders) {
          const a = at(left, column);
          const b = at(right, column);
          if (a === b) continue;
          if (a == null) return 1;
          if (b == null) return -1;
          const cmp = a > b ? 1 : -1;
          return options.ascending === false ? -cmp : cmp;
        }
        return 0;
      });
    }

    async function execute() {
      state.queries.push(name);
      state.calls.push({ table: name, equals: { ...equals }, inFilter, range: [from, to], limit, head });
      const cfg = tables[name] || { rows: [] };
      if (cfg.error) return { data: null, count: null, error: cfg.error };
      const rows = rowsMatching();
      if (head) return { data: null, count: rows.length, error: null };
      const start = from ?? 0;
      const end = to ?? (limit != null ? start + limit - 1 : rows.length - 1);
      return { data: rows.slice(start, end + 1), count: countMode ? rows.length : null, error: null };
    }

    return builder;
  };

  state.db = { from: table };
  return state;
}

async function composeApp(state) {
  globalThis.__MBH_CATALOG_FALLBACK__ = state;
  const { default: tests } = await import("../src/routes/tests.ts");
  const app = new Hono();
  app.route("/api/v1/tests", tests);
  return app;
}

async function getCatalog(state) {
  const { resetTestsCatalogCache } = await import("../src/routes/tests/catalog-snapshot.ts");
  resetTestsCatalogCache();
  const app = await composeApp(state);
  const response = await app.request("/api/v1/tests", {}, {});
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.ok, true, JSON.stringify(body));
  return body.data;
}

/* ------------------------------- фикстуры -------------------------------- */

const TOPIC = "b2000000-0000-4000-8000-000000000077";
const DRAFT_TEST = "aaaaaaaa-0000-4000-8000-000000000001";
const METHODICAL_TEST = "aaaaaaaa-0000-4000-8000-000000000002";

function testRow(id, index, extra = {}) {
  return {
    id,
    title: `Тест ${index}`,
    subject_id: null,
    module_id: null,
    topic_id: TOPIC,
    time_limit_sec: null,
    max_attempts: 1,
    is_published: true,
    created_at: new Date(Date.UTC(2026, 0, 1) + index * 60_000).toISOString(),
    source_key: `src:${index}`,
    order_index: index,
    subjects: { name: "Физиология", slug: "physiology", course_number: 2, semester: 3 },
    topics: { knowledge_level: "basic" },
    archived_at: null,
    ...extra,
  };
}

/* --------------------------------- тесты --------------------------------- */

test("CATALOG-FALLBACK-LIVE: тест с черновой связью не получает вопросы темы, банк без связей получает", async () => {
  const rows = [
    testRow(DRAFT_TEST, 1),
    testRow(METHODICAL_TEST, 2),
  ];
  // У первого теста связь есть, но вопрос черновой (живых 0).
  // У второго теста связей в test_questions нет вовсе (банк из методички).
  const links = [
    {
      test_id: DRAFT_TEST,
      question_id: "q-draft-1",
      questions: {
        id: "q-draft-1",
        text: "Черновой вопрос",
        answer: "A",
        options: [],
        is_published: false,
        archived_at: null,
      },
    },
  ];
  const questions = Array.from({ length: 3 }, (_, index) => ({
    id: `q-live-${index + 1}`,
    topic_id: TOPIC,
    module_id: null,
    is_published: true,
    archived_at: null,
  }));

  const state = makeDb({ tests: { rows }, test_questions: { rows: links }, questions: { rows: questions } });
  const data = await getCatalog(state);

  const byId = new Map(data.items.map((item) => [item.id, item]));
  assert.equal(byId.get(DRAFT_TEST).questions_count, 0, "есть связь (пусть и черновая) — фолбэк по теме не должен срабатывать");
  assert.equal(byId.get(METHODICAL_TEST).questions_count, 3, "связей нет вовсе — фолбэк по теме отдаёт вопросы темы");
});

test("CATALOG-FALLBACK-LIVE: архивная связь тоже считается связью", async () => {
  const rows = [testRow(DRAFT_TEST, 1)];
  const links = [
    {
      test_id: DRAFT_TEST,
      question_id: "q-archived-1",
      questions: {
        id: "q-archived-1",
        text: "Архивный вопрос",
        answer: "A",
        options: [],
        is_published: true,
        archived_at: "2026-01-01T00:00:00.000Z",
      },
    },
  ];
  const questions = Array.from({ length: 3 }, (_, index) => ({
    id: `q-live-${index + 1}`,
    topic_id: TOPIC,
    module_id: null,
    is_published: true,
    archived_at: null,
  }));

  const state = makeDb({ tests: { rows }, test_questions: { rows: links }, questions: { rows: questions } });
  const data = await getCatalog(state);

  assert.equal(data.items.length, 1);
  assert.equal(data.items[0].questions_count, 0, "связь на архивный вопрос — связь есть, фолбэк не нужен");
});
