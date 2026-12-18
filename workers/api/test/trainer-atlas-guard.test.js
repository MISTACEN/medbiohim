/**
 * У-462: /admin/atlas/* закрыт админским guard'ом.
 *
 * Поднимается настоящий роутер `src/routes/trainer-atlas.ts` вместе с настоящим
 * `middleware/auth.ts` (requireAuth + requireAdmin). Подменён только край
 * `lib/supabase.ts`: проверка bearer-токена и клиент БД — фейковые.
 *
 * Проверяем поведение, а не текст исходника:
 *  - без токена — 401 на маршрутах;
 *  - роль student — 403 на всех четырёх маршрутах, ответ в БД не пишется;
 *  - роль admin — проходит guard, обработчики отвечают как раньше.
 *
 * Run: node --test test/trainer-atlas-guard.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const STUDENT = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.test" };
const ADMIN = { id: "22222222-2222-4222-8222-222222222222", email: "admin@example.test" };
const STUDENT_TOKEN = "student-token";
const ADMIN_TOKEN = "admin-token";
const CARD_ID = "33333333-3333-4333-8333-333333333333";

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_ATLAS__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const user = state.tokens[token];
  if (!user) return null;
  return { user, accessToken: token };
}
export function createUserClient(_env, accessToken) {
  return globalThis.__MBH_ATLAS__.dbFor(accessToken);
}
export function createServiceClient() { return null; }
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

/** Мини-клиент Supabase: eq/limit/range/order, insert+select+single, head+count. */
function makeDb(roles, tables) {
  function from(table) {
    const query = { table, filters: [], limit: null, range: null, head: false };
    const rows = () => (tables[table] ||= []);

    function matched() {
      let out = rows().slice();
      for (const [column, value] of query.filters) {
        out = out.filter((row) => String(row?.[column]) === String(value));
      }
      return typeof query.limit === "number" ? out.slice(0, query.limit) : out;
    }

    function execute() {
      if (table === "user_roles") {
        return { data: roles.map((code) => ({ roles: { code } })), error: null, count: null };
      }
      if (query.head) return { data: null, error: null, count: matched().length };
      let out = matched();
      if (query.range) out = out.slice(query.range[0], query.range[1] + 1);
      return { data: out, error: null, count: out.length };
    }

    const api = {
      select(_columns, options) {
        if (options?.head) query.head = true;
        return api;
      },
      insert(row) {
        rows().push(...(Array.isArray(row) ? row : [row]));
        return api;
      },
      eq(column, value) {
        query.filters.push([column, value]);
        return api;
      },
      limit(value) {
        query.limit = value;
        return api;
      },
      order() {
        return api;
      },
      range(start, end) {
        query.range = [start, end];
        return api;
      },
      maybeSingle() {
        const result = execute();
        return Promise.resolve({ data: (result.data || [])[0] ?? null, error: result.error });
      },
      single() {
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

/** Свежее состояние на каждый тест. */
function setup({ cards = [], answers = [] } = {}) {
  const tables = {
    trainer_atlas_cards: cards.map((card) => ({ ...card })),
    trainer_atlas_answers: answers.map((answer) => ({ ...answer })),
  };
  const rolesByToken = { [ADMIN_TOKEN]: ["admin"], [STUDENT_TOKEN]: ["student"] };
  const state = {
    tokens: { [ADMIN_TOKEN]: ADMIN, [STUDENT_TOKEN]: STUDENT },
    tables,
    dbFor(accessToken) {
      return makeDb(rolesByToken[accessToken] || [], tables);
    },
  };
  globalThis.__MBH_ATLAS__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: trainerAtlas } = await import("../src/routes/trainer-atlas.ts");
    const app = new Hono();
    app.route("/admin/atlas", trainerAtlas);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path, { method = "GET", token, body } = {}) {
  const app = await compose();
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await app.request(
    path,
    { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) },
    {},
  );
  return { status: response.status, body: await response.json() };
}

test("без токена: 401 на GET /feed и POST /answer", async () => {
  setup();
  const feed = await request("/admin/atlas/feed");
  assert.equal(feed.status, 401);
  assert.equal(feed.body.ok, false);
  assert.equal(feed.body.error.code, "UNAUTHORIZED");

  const answer = await request("/admin/atlas/answer", {
    method: "POST",
    body: { card_id: CARD_ID, selected_annotation: "a1" },
  });
  assert.equal(answer.status, 401);
  assert.equal(answer.body.error.code, "UNAUTHORIZED");
});

test("роль student: 403 на всех четырёх маршрутах, ответ в БД не пишется", async () => {
  const state = setup({
    cards: [{ id: CARD_ID, is_published: true, annotations: [{ id: "a1", number: "1", label: "ядро" }] }],
  });

  const feed = await request("/admin/atlas/feed", { token: STUDENT_TOKEN });
  assert.equal(feed.status, 403);
  assert.equal(feed.body.ok, false);
  assert.equal(feed.body.error.code, "FORBIDDEN");

  const card = await request(`/admin/atlas/feed/${CARD_ID}`, { token: STUDENT_TOKEN });
  assert.equal(card.status, 403);

  const answer = await request("/admin/atlas/answer", {
    method: "POST",
    token: STUDENT_TOKEN,
    body: { card_id: CARD_ID, selected_annotation: "a1" },
  });
  assert.equal(answer.status, 403);
  assert.equal(answer.body.error.code, "FORBIDDEN");

  const stats = await request(`/admin/atlas/feedback/${CARD_ID}/stats`, { token: STUDENT_TOKEN });
  assert.equal(stats.status, 403);

  assert.equal(state.tables.trainer_atlas_answers.length, 0, "студент не записал ответ");
});

test("роль admin: проходит guard, обработчики отвечают как раньше", async () => {
  const state = setup({
    cards: [{
      id: CARD_ID,
      subject_slug: "histology",
      title: "Карточка",
      is_published: true,
      annotations: [{ id: "a1", number: "1", label: "ядро" }],
    }],
  });

  const feed = await request("/admin/atlas/feed", { token: ADMIN_TOKEN });
  assert.equal(feed.status, 200);
  assert.equal(feed.body.ok, true);
  assert.equal(feed.body.data.items.length, 1);

  const answer = await request("/admin/atlas/answer", {
    method: "POST",
    token: ADMIN_TOKEN,
    body: { card_id: CARD_ID, selected_annotation: "a1" },
  });
  assert.equal(answer.status, 200);
  assert.equal(answer.body.ok, true);
  assert.equal(answer.body.data.is_correct, true);
  assert.equal(state.tables.trainer_atlas_answers.length, 1);
  assert.equal(state.tables.trainer_atlas_answers[0].user_id, ADMIN.id);
});
