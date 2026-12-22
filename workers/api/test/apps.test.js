/**
 * OS-APP-CONSTRUCTOR-1 — контракт каркаса CRUD мини-инструментов /apps.
 *
 * Тест поднимает настоящий Hono-роут `src/routes/apps.ts` с фейковым Supabase
 * (как остальные контрактные тесты workers/api/test): реальная БД не
 * участвует. Таблица `os_app_definitions` в прод-БД ещё не создана (черновик
 * database/migrations/20261221draft_os_app_definitions.sql), маршрут не
 * зарегистрирован в src/index.ts — тест проверяет сам каркас: список с
 * пагинацией, создание с валидацией реестра блоков, доступ (404/403), 503 при
 * отсутствии таблицы (42P01), запрет JS/HTML-ключей в схеме, аноним → 401.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const APP_OWN_1 = "c1000000-0000-4000-8000-000000000011";
const APP_OWN_2 = "c1000000-0000-4000-8000-000000000012";
const APP_PUBLIC = "c1000000-0000-4000-8000-000000000013";
const APP_PRIVATE = "c1000000-0000-4000-8000-000000000014";
const TOKEN = "student-token";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_APPS__;
  const header = c.req.header("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || !state.tokens.includes(token)) {
    return c.json({ ok: false, error: { code: "UNAUTHORIZED", message: "Требуется авторизация" }, requestId: "test" }, 401);
  }
  c.set("user", state.user);
  c.set("accessToken", token);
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
        /* fall through to the real resolver */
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

/** Валидная схема (формат — инкремент-док OS-APP-CONSTRUCTOR-INCREMENT1). */
const VALID_SCHEMA = {
  blocks: [
    {
      id: "q1",
      type: "question_drill",
      data_source: "user_questions",
      params: { count: 10, difficulty: "easy", shuffle: true },
      layout: { x: 1, y: 0, w: 6, h: 2 },
    },
  ],
};

/** Мини-двойник Supabase: eq/limit/order, insert/update/delete, maybeSingle/single; опция fail — 42P01. */
function makeDb({ tables, fail = new Set() }) {
  return {
    from(tableName) {
      const ctx = { table: tableName, op: "select", payload: null, filters: [], orders: [], limit: null };
      const rowsOf = () => (tables[ctx.table] || (tables[ctx.table] = []));

      const isFailed = () => fail.has(ctx.table);
      const dbError = () => ({ code: "42P01", message: `relation "${ctx.table}" does not exist` });

      const matches = (row) =>
        ctx.filters.every(([kind, column, value]) => {
          if (kind === "eq") return String(row[column] ?? "") === String(value ?? "");
          return true;
        });

      const exec = () => {
        if (isFailed()) return { data: null, error: dbError() };
        const rows = rowsOf();
        if (ctx.op === "insert") {
          const row = { id: globalThis.crypto.randomUUID(), created_at: new Date().toISOString(), ...ctx.payload };
          rows.push(row);
          return { data: [row], error: null };
        }
        if (ctx.op === "update") {
          const hit = rows.filter(matches);
          for (const row of hit) Object.assign(row, ctx.payload);
          return { data: hit, error: null };
        }
        if (ctx.op === "delete") {
          const hit = rows.filter(matches);
          const keep = rows.filter((row) => !matches(row));
          rows.splice(0, rows.length, ...keep);
          return { data: hit, error: null };
        }
        let hit = rows.filter(matches).map((row) => ({ ...row }));
        for (const [column, ascending] of [...ctx.orders].reverse()) {
          hit.sort((a, b) => {
            const av = String(a[column] ?? "");
            const bv = String(b[column] ?? "");
            if (av < bv) return ascending ? -1 : 1;
            if (av > bv) return ascending ? 1 : -1;
            return 0;
          });
        }
        if (ctx.limit != null) hit = hit.slice(0, ctx.limit);
        return { data: hit, error: null };
      };

      const single = (maybe) => {
        const result = exec();
        if (result.error) return Promise.resolve({ data: null, error: result.error });
        const row = (result.data || [])[0] ?? null;
        if (!row && !maybe) return Promise.resolve({ data: null, error: { code: "PGRST116", message: "no rows" } });
        return Promise.resolve({ data: row, error: null });
      };

      const query = {
        select() {
          return query;
        },
        insert(payload) {
          ctx.op = "insert";
          ctx.payload = payload;
          return query;
        },
        update(payload) {
          ctx.op = "update";
          ctx.payload = payload;
          return query;
        },
        delete() {
          ctx.op = "delete";
          return query;
        },
        eq(column, value) {
          ctx.filters.push(["eq", column, value]);
          return query;
        },
        order(column, options) {
          ctx.orders.push([column, options?.ascending !== false]);
          return query;
        },
        limit(n) {
          ctx.limit = n;
          return query;
        },
        maybeSingle() {
          return single(true);
        },
        single() {
          return single(false);
        },
        then(resolve, reject) {
          return Promise.resolve(exec()).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

function fakeState({ apps = [], user = USER, fail = new Set() } = {}) {
  const stamp = "2026-12-20T00:00:00Z";
  const tables = {
    os_app_definitions: apps.map((row) => ({
      owner_id: USER,
      kind: "dashboard",
      title: "Моё приложение",
      description: null,
      schema: VALID_SCHEMA,
      is_public: false,
      version: 1,
      created_at: stamp,
      updated_at: stamp,
      ...row,
    })),
  };
  const state = {
    user: { id: user, email: "student@example.com" },
    tokens: [TOKEN],
    tables,
  };
  state.db = makeDb({ tables, fail });
  return state;
}

async function composeApp(state) {
  globalThis.__MBH_APPS__ = state;
  const { default: apps } = await import("../src/routes/apps.ts");
  const app = new Hono();
  app.route("/api/v1/apps", apps);
  return app;
}

function jsonRequest(method, body, { token = TOKEN } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
}

function validApp(extra = {}) {
  return { kind: "dashboard", title: "Фарма-пульт", description: "для экзамена", schema: VALID_SCHEMA, ...extra };
}

test("список: свои + публичные, пагинация, чужое приватное не видно", async () => {
  const state = fakeState({
    apps: [
      { id: APP_OWN_1, owner_id: USER, title: "Моё 1", is_public: false, created_at: "2026-12-01T00:00:00Z" },
      { id: APP_OWN_2, owner_id: USER, title: "Моё 2", is_public: false, created_at: "2026-12-02T00:00:00Z" },
      { id: APP_PUBLIC, owner_id: OTHER, title: "Публичное", is_public: true, created_at: "2026-12-03T00:00:00Z" },
      { id: APP_PRIVATE, owner_id: OTHER, title: "Чужое приватное", is_public: false, created_at: "2026-12-04T00:00:00Z" },
    ],
  });
  const app = await composeApp(state);

  const page1 = await app.request("/api/v1/apps?page=1&page_size=2", jsonRequest("GET"));
  assert.equal(page1.status, 200);
  const body1 = await page1.json();
  assert.equal(body1.data.total, 3, "чужих приватных нет в выдаче");
  assert.deepEqual(
    body1.data.items.map((row) => row.id),
    [APP_PUBLIC, APP_OWN_2],
    "страница 1: 2 свежих по created_at desc",
  );
  assert.equal(body1.data.page, 1);
  assert.equal(body1.data.page_size, 2);

  const page2 = await app.request("/api/v1/apps?page=2&page_size=2", jsonRequest("GET"));
  const body2 = await page2.json();
  assert.deepEqual(body2.data.items.map((row) => row.id), [APP_OWN_1], "страница 2: остаток");

  const all = await app.request("/api/v1/apps", jsonRequest("GET"));
  assert.equal((await all.json()).data.items.length, 3, "без параметров — страница по умолчанию 20");
});

test("создание: 201, владелец из сессии, version=1; 422 на невалидную схему", async () => {
  const state = fakeState();
  const app = await composeApp(state);

  const created = await app.request("/api/v1/apps", jsonRequest("POST", validApp({ title: "  Пульт  " })));
  assert.equal(created.status, 201);
  const body = await created.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.app.owner_id, USER, "владелец — из сессии, не из тела");
  assert.equal(body.data.app.kind, "dashboard");
  assert.equal(body.data.app.title, "Пульт");
  assert.equal(body.data.app.version, 1);
  assert.equal(state.tables.os_app_definitions.length, 1, "валидный запрос записал ровно одну строку");

  for (const bad of [
    validApp({ schema: { blocks: [{ type: "magic_block", data_source: "none" }] } }),
    validApp({ schema: { blocks: [{ type: "question_drill", data_source: "srs_cards" }] } }),
    validApp({ schema: { blocks: [] } }),
    validApp({ schema: { blocks: "not-array" } }),
    validApp({ schema: { blocks: [{ type: "question_drill", data_source: "user_questions", params: { count: "5" } }] } }),
    validApp({ schema: { blocks: [{ type: "question_drill", data_source: "user_questions", params: { magic: 1 } }] } }),
    validApp({ kind: "shuttle" }),
    validApp({ title: "   " }),
    validApp({ is_public: "yes" }),
    validApp({ owner_id: OTHER }),
  ]) {
    const response = await app.request("/api/v1/apps", jsonRequest("POST", bad));
    assert.equal(response.status, 422, JSON.stringify(bad));
    const err = await response.json();
    assert.equal(err.error.code, "VALIDATION_ERROR");
    assert.ok(Array.isArray(err.error.details?.errors), "422 отдаёт список ошибок валидации");
  }
  assert.equal(state.tables.os_app_definitions.length, 1, "невалидные запросы не пишут в БД");
});

test("создание: запрет произвольного JS/HTML в схеме (html/script/onClick/URL javascript:)", async () => {
  const state = fakeState();
  const app = await composeApp(state);

  const dirty = [
    { blocks: [{ type: "question_drill", data_source: "user_questions", html: "<script>alert(1)</script>" }] },
    { blocks: [{ type: "question_drill", data_source: "user_questions", onClick: "alert(1)" }] },
    { blocks: [{ type: "resource_list", data_source: "workspace_items", params: { topics: ["javascript:alert(1)"] } }] },
    { blocks: [{ type: "resource_list", data_source: "workspace_items", params: { topics: ["data:text/html,<svg>"] } }] },
    { blocks: [{ type: "question_drill", data_source: "user_questions", dangerouslySetInnerHTML: { __html: "x" } }] },
    { blocks: [{ type: "question_drill", data_source: "user_questions" }], Script: "bad" },
  ];
  for (const schema of dirty) {
    const response = await app.request("/api/v1/apps", jsonRequest("POST", validApp({ schema })));
    assert.equal(response.status, 422, JSON.stringify(schema));
    const err = await response.json();
    assert.equal(err.error.code, "VALIDATION_ERROR", JSON.stringify(schema));
  }
  assert.equal(state.tables.os_app_definitions.length, 0, "запрещённые схемы не сохраняются");
});

test("GET /:id: своё — 200; чужое приватное — 404; чужое публичное — 200; битый id — 422", async () => {
  const state = fakeState({
    apps: [
      { id: APP_OWN_1, owner_id: USER, title: "Моё" },
      { id: APP_PRIVATE, owner_id: OTHER, title: "Чужое", is_public: false },
      { id: APP_PUBLIC, owner_id: OTHER, title: "Публичное", is_public: true },
    ],
  });
  const app = await composeApp(state);

  const own = await app.request(`/api/v1/apps/${APP_OWN_1}`, jsonRequest("GET"));
  assert.equal(own.status, 200);
  assert.equal((await own.json()).data.app.id, APP_OWN_1);

  assert.equal((await app.request(`/api/v1/apps/${APP_PRIVATE}`, jsonRequest("GET"))).status, 404);
  assert.equal((await app.request(`/api/v1/apps/${APP_PUBLIC}`, jsonRequest("GET"))).status, 200);
  assert.equal((await app.request("/api/v1/apps/not-a-uuid", jsonRequest("GET"))).status, 422);
  assert.equal((await app.request("/api/v1/apps/c1000000-0000-4000-8000-00000000ffff", jsonRequest("GET"))).status, 404);
});

test("PATCH владельцем: 200, version+1; битая схема/пусто/чужое поле — 422", async () => {
  const state = fakeState({ apps: [{ id: APP_OWN_1, owner_id: USER, version: 2 }] });
  const app = await composeApp(state);

  const renamed = await app.request(`/api/v1/apps/${APP_OWN_1}`, jsonRequest("PATCH", { title: "Новое имя" }));
  assert.equal(renamed.status, 200);
  const body = await renamed.json();
  assert.equal(body.data.app.title, "Новое имя");
  assert.equal(body.data.app.version, 3, "каждое изменение — version + 1");

  const schemaPatch = await app.request(
    `/api/v1/apps/${APP_OWN_1}`,
    jsonRequest("PATCH", {
      schema: { blocks: [{ type: "srs_deck", data_source: "srs_cards", params: { tags: ["фарма"], mode: "due" } }] },
    }),
  );
  assert.equal(schemaPatch.status, 200);
  assert.equal((await schemaPatch.json()).data.app.version, 4);

  for (const bad of [
    {},
    { title: "   " },
    { owner_id: OTHER },
    { schema: { blocks: [{ type: "nope", data_source: "none" }] } },
    { schema: { blocks: [{ type: "question_drill", data_source: "user_questions", style: "color:red" }] } },
  ]) {
    const response = await app.request(`/api/v1/apps/${APP_OWN_1}`, jsonRequest("PATCH", bad));
    assert.equal(response.status, 422, JSON.stringify(bad));
  }
});

test("PATCH/DELETE не владельцем: приватное — 404, публичное — 403", async () => {
  const state = fakeState({
    apps: [
      { id: APP_PRIVATE, owner_id: OTHER, is_public: false },
      { id: APP_PUBLIC, owner_id: OTHER, is_public: true },
    ],
  });
  const app = await composeApp(state);

  assert.equal((await app.request(`/api/v1/apps/${APP_PRIVATE}`, jsonRequest("PATCH", { title: "x" }))).status, 404);
  assert.equal((await app.request(`/api/v1/apps/${APP_PUBLIC}`, jsonRequest("PATCH", { title: "x" }))).status, 403);
  assert.equal((await app.request(`/api/v1/apps/${APP_PRIVATE}`, jsonRequest("DELETE"))).status, 404);
  assert.equal((await app.request(`/api/v1/apps/${APP_PUBLIC}`, jsonRequest("DELETE"))).status, 403);
});

test("DELETE владельцем: 200, повторный — 404", async () => {
  const state = fakeState({ apps: [{ id: APP_OWN_1, owner_id: USER }] });
  const app = await composeApp(state);

  const deleted = await app.request(`/api/v1/apps/${APP_OWN_1}`, jsonRequest("DELETE"));
  assert.equal(deleted.status, 200);
  assert.equal((await deleted.json()).data.deleted, true);
  assert.equal(state.tables.os_app_definitions.length, 0);
  assert.equal((await app.request(`/api/v1/apps/${APP_OWN_1}`, jsonRequest("DELETE"))).status, 404);
  assert.equal((await app.request(`/api/v1/apps/${APP_OWN_1}`, jsonRequest("GET"))).status, 404);
});

test("таблицы нет в БД (42P01) → 503 DB_UNAVAILABLE, не 500", async () => {
  const state = fakeState({ fail: new Set(["os_app_definitions"]) });
  const app = await composeApp(state);

  const list = await app.request("/api/v1/apps", jsonRequest("GET"));
  assert.equal(list.status, 503);
  assert.equal((await list.json()).error.code, "DB_UNAVAILABLE");

  const create = await app.request("/api/v1/apps", jsonRequest("POST", validApp()));
  assert.equal(create.status, 503);
  assert.equal((await create.json()).error.code, "DB_UNAVAILABLE");
});

test("аноним → 401", async () => {
  const app = await composeApp(fakeState());
  const response = await app.request("/api/v1/apps", jsonRequest("GET", undefined, { token: null }));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.code, "UNAUTHORIZED");
});
