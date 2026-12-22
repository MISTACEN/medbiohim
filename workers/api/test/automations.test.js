/**
 * OS-AUTOMATION-1 — контракт API /automations на фейковой БД (без сети и прод-БД).
 *
 * Тест поднимает настоящий Hono-роут `src/routes/automations.ts` со стабом
 * requireAuth (как соседние контрактные тесты). Таблица автоматизаций в
 * прод-БД ещё не создана (черновик 20261222draft_automation_rules.sql),
 * маршрут не зарегистрирован в src/index.ts — проверяем сам каркас:
 * список, создание (валидация 422 / лимит / чужой scope), чтение/правка/
 * удаление своих, чужие 404, журнал, 503 без таблицы, 401 без токена.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const GROUP = "a1000000-0000-4000-8000-000000000002";
const RULE_OWN = "c1000000-0000-4000-8000-000000000001";
const RULE_OWN2 = "c1000000-0000-4000-8000-000000000002";
const RULE_OTHER = "c1000000-0000-4000-8000-000000000003";
const RUN_1 = "d1000000-0000-4000-8000-000000000001";
const RUN_2 = "d1000000-0000-4000-8000-000000000002";
const TOKEN = "student-token";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_AUTOMATIONS__;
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

const nowIso = () => new Date().toISOString();

function makeDb(state) {
  return {
    from(tableName) {
      const ctx = { table: tableName, op: "select", payload: null, filters: [], orders: [], limit: null };
      const rowsOf = () => (state.tables[ctx.table] || (state.tables[ctx.table] = []));
      const matches = (row) =>
        ctx.filters.every(([kind, column, value]) => {
          if (kind === "eq") return String(row[column] ?? "") === String(value ?? "");
          if (kind === "in") return (value || []).map(String).includes(String(row[column] ?? ""));
          if (kind === "is") return value === null ? row[column] == null : row[column] === value;
          if (kind === "gte") return String(row[column] ?? "") >= String(value ?? "");
          if (kind === "lte") return String(row[column] ?? "") <= String(value ?? "");
          return true;
        });
      const exec = () => {
        if (state.missing.has(tableName)) {
          return {
            data: null,
            error: { code: "42P01", message: `relation "public.${tableName}" does not exist` },
          };
        }
        const rows = rowsOf();
        if (ctx.op === "insert") {
          const items = Array.isArray(ctx.payload) ? ctx.payload : [ctx.payload];
          const created = [];
          for (const item of items) {
            const row = { id: globalThis.crypto.randomUUID(), created_at: nowIso(), ...item };
            if (ctx.table === "automation_runs") {
              if (rows.some((r) => r.rule_id === row.rule_id && r.dedupe_key === row.dedupe_key)) {
                return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
              }
            }
            rows.push(row);
            created.push(row);
          }
          return { data: created, error: null };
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
        in(column, values) {
          ctx.filters.push(["in", column, values]);
          return query;
        },
        is(column, value) {
          ctx.filters.push(["is", column, value]);
          return query;
        },
        gte(column, value) {
          ctx.filters.push(["gte", column, value]);
          return query;
        },
        lte(column, value) {
          ctx.filters.push(["lte", column, value]);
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

function ruleRow(overrides = {}) {
  const stamp = nowIso();
  return {
    conditions: [],
    actions: [{ type: "notify.inapp", params: { title: "Привет", href: "/" } }],
    scope: { kind: "self" },
    is_active: true,
    max_runs_per_day: 20,
    version: 1,
    created_at: stamp,
    updated_at: stamp,
    ...overrides,
  };
}

function fakeState({ rules = [], runs = [], roles = [], user = USER, missing = [] } = {}) {
  const state = {
    user: { id: user, email: "student@example.com" },
    tokens: [TOKEN],
    missing: new Set(missing),
    tables: {
      automation_rules: rules.map(ruleRow),
      automation_runs: runs.map((row) => ({ created_at: nowIso(), ...row })),
      user_roles: roles.map((code) => ({ user_id: user, roles: { code } })),
      notifications: [],
      srs_cards: [],
    },
  };
  state.db = makeDb(state);
  return state;
}

async function composeApp(state) {
  globalThis.__MBH_AUTOMATIONS__ = state;
  const { default: automations } = await import("../src/routes/automations.ts");
  const app = new Hono();
  app.route("/api/v1/automations", automations);
  return app;
}

function jsonRequest(method, body, { token = TOKEN } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
}

const validRule = (overrides = {}) => ({
  title: "После теста",
  trigger: { code: "event.test_attempt_completed", params: {} },
  conditions: [{ field: "percent", op: "lte", value: 60 }],
  actions: [
    {
      type: "notify.inapp",
      params: { title: "Тест: {percent}%", body: "Балл {score} из {max_score}", href: "/tests" },
    },
  ],
  scope: { kind: "self" },
  ...overrides,
});

test("1. GET /automations: только свои правила и счётчик активных", async () => {
  const state = fakeState({
    rules: [
      { id: RULE_OWN, owner_id: USER, title: "Моё активное", is_active: true },
      { id: RULE_OWN2, owner_id: USER, title: "Моё выключенное", is_active: false },
      { id: RULE_OTHER, owner_id: OTHER, title: "Чужое", is_active: true },
    ],
  });
  const app = await composeApp(state);
  const response = await app.request("/api/v1/automations", jsonRequest("GET"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.deepEqual(body.data.items.map((row) => row.id).sort(), [RULE_OWN, RULE_OWN2].sort());
  assert.equal(body.data.active, 1);
});

test("2. POST /automations: валидное правило создаётся с owner_id из сессии", async () => {
  const state = fakeState();
  const app = await composeApp(state);
  const response = await app.request("/api/v1/automations", jsonRequest("POST", validRule()));
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.rule.owner_id, USER, "владелец — из сессии, не из тела");
  assert.equal(body.data.rule.version, 1);
  assert.equal(body.data.rule.is_active, true);
  assert.equal(body.data.rule.max_runs_per_day, 20);
  assert.equal(body.data.rule.trigger.code, "event.test_attempt_completed");
  assert.equal(state.tables.automation_rules.length, 1);
});

test("3. POST: неизвестный триггер → 422 со списком разрешённых, запись не идёт", async () => {
  const state = fakeState();
  const app = await composeApp(state);
  for (const code of ["magic.trigger", "event.srs_due"]) {
    const response = await app.request(
      "/api/v1/automations",
      jsonRequest("POST", validRule({ trigger: { code, params: {} } })),
    );
    assert.equal(response.status, 422, code);
    const body = await response.json();
    assert.equal(body.error.code, "VALIDATION_ERROR");
    const errors = body.error.details.errors.join(" ");
    assert.match(errors, /trigger\.code/);
    assert.deepEqual(body.error.details.allowed.triggers.sort(), ["event.test_attempt_completed", "time.daily_at"]);
  }
  assert.equal(state.tables.automation_rules.length, 0);
});

test("4. POST: >5 действий, действие вне whitelist, href вне списка, чужой плейсхолдер → 422", async () => {
  const state = fakeState();
  const app = await composeApp(state);
  const badInputs = [
    validRule({
      actions: Array.from({ length: 6 }, () => ({ type: "notify.inapp", params: { title: "Т", href: "/" } })),
    }),
    validRule({ actions: [{ type: "task.create", params: { title: "Задача" } }] }),
    validRule({ actions: [{ type: "notify.inapp", params: { title: "Т", href: "https://evil.example" } }] }),
    validRule({ actions: [{ type: "notify.inapp", params: { title: "{secret}", href: "/" } }] }),
    validRule({ conditions: [{ field: "percent", op: "regex", value: ".*" }] }),
  ];
  for (const input of badInputs) {
    const response = await app.request("/api/v1/automations", jsonRequest("POST", input));
    assert.equal(response.status, 422, JSON.stringify(input.actions));
    assert.equal((await response.json()).error.code, "VALIDATION_ERROR");
  }
  assert.equal(state.tables.automation_rules.length, 0, "невалидные запросы не пишут в БД");
});

test("5. POST: scope ≠ self студенту запрещён (403), преподавателю можно (201)", async () => {
  const studentState = fakeState();
  const studentApp = await composeApp(studentState);
  const denied = await studentApp.request(
    "/api/v1/automations",
    jsonRequest("POST", validRule({ scope: { kind: `group:${GROUP}` } })),
  );
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).error.code, "FORBIDDEN");
  assert.equal(studentState.tables.automation_rules.length, 0);

  const teacherState = fakeState({ roles: ["teacher"] });
  const teacherApp = await composeApp(teacherState);
  const allowed = await teacherApp.request(
    "/api/v1/automations",
    jsonRequest("POST", validRule({ scope: { kind: `group:${GROUP}` } })),
  );
  assert.equal(allowed.status, 201);
  assert.equal((await allowed.json()).data.rule.scope.kind, `group:${GROUP}`);

  // Преподаватель не может создать правило чужого student-скоупа без проверки?
  // Scope shape валиден, роль teacher есть — создаётся (область проверит движок).
  const byStudent = await teacherApp.request(
    "/api/v1/automations",
    jsonRequest("POST", validRule({ scope: { kind: `student:${OTHER}` } })),
  );
  assert.equal(byStudent.status, 201);
});

test("6. POST: лимит 20 активных правил → 422 RULE_LIMIT", async () => {
  const rules = Array.from({ length: 20 }, (_, index) => ({
    id: `c1000000-0000-4000-8000-${String(index + 100).padStart(12, "0")}`,
    owner_id: USER,
    title: `Правило ${index}`,
    is_active: true,
  }));
  const state = fakeState({ rules });
  const app = await composeApp(state);
  const response = await app.request("/api/v1/automations", jsonRequest("POST", validRule()));
  assert.equal(response.status, 422);
  const body = await response.json();
  assert.equal(body.error.code, "RULE_LIMIT");
  assert.equal(state.tables.automation_rules.length, 20);
});

test("7. чужое правило: GET/PATCH/DELETE и журнал → 404", async () => {
  const state = fakeState({
    rules: [{ id: RULE_OTHER, owner_id: OTHER, title: "Чужое" }],
  });
  const app = await composeApp(state);
  assert.equal((await app.request(`/api/v1/automations/${RULE_OTHER}`, jsonRequest("GET"))).status, 404);
  assert.equal(
    (await app.request(`/api/v1/automations/${RULE_OTHER}`, jsonRequest("PATCH", { title: "Моя правка" }))).status,
    404,
  );
  assert.equal((await app.request(`/api/v1/automations/${RULE_OTHER}`, jsonRequest("DELETE"))).status, 404);
  assert.equal((await app.request(`/api/v1/automations/${RULE_OTHER}/runs`, jsonRequest("GET"))).status, 404);
  assert.equal(state.tables.automation_rules.length, 1, "чужое правило не изменено и не удалено");
  assert.equal(state.tables.automation_rules[0].title, "Чужое");
});

test("8. PATCH своего правила: version++, правка полей; невалидный PATCH → 422", async () => {
  const state = fakeState({
    rules: [
      { id: RULE_OWN, owner_id: USER, title: "Старое имя", version: 1, trigger: { code: "time.daily_at", params: { at: "09:00", days: [1, 2, 3, 4, 5, 6, 7] } }, conditions: [] },
    ],
  });
  const app = await composeApp(state);
  const patched = await app.request(
    `/api/v1/automations/${RULE_OWN}`,
    jsonRequest("PATCH", { title: "Новое имя", is_active: false }),
  );
  assert.equal(patched.status, 200);
  const body = await patched.json();
  assert.equal(body.data.rule.title, "Новое имя");
  assert.equal(body.data.rule.is_active, false);
  assert.equal(body.data.rule.version, 2, "версия растёт при правке");

  const invalid = await app.request(
    `/api/v1/automations/${RULE_OWN}`,
    jsonRequest("PATCH", { trigger: { code: "magic", params: {} } }),
  );
  assert.equal(invalid.status, 422);

  const empty = await app.request(`/api/v1/automations/${RULE_OWN}`, jsonRequest("PATCH", {}));
  assert.equal(empty.status, 422);

  const badId = await app.request("/api/v1/automations/not-a-uuid", jsonRequest("GET"));
  assert.equal(badId.status, 422);
});

test("9. PATCH/DELETE только владелец: даже admin не правит чужое (404), своё удаляется", async () => {
  const state = fakeState({
    roles: ["admin"],
    rules: [
      { id: RULE_OWN, owner_id: USER, title: "Моё" },
      { id: RULE_OTHER, owner_id: OTHER, title: "Чужое" },
    ],
  });
  const app = await composeApp(state);
  assert.equal(
    (await app.request(`/api/v1/automations/${RULE_OTHER}`, jsonRequest("PATCH", { title: "Аудит" }))).status,
    404,
    "API правит только свои правила",
  );
  assert.equal((await app.request(`/api/v1/automations/${RULE_OTHER}`, jsonRequest("DELETE"))).status, 404);

  const removed = await app.request(`/api/v1/automations/${RULE_OWN}`, jsonRequest("DELETE"));
  assert.equal(removed.status, 200);
  assert.equal((await removed.json()).data.deleted, true);
  assert.equal((await app.request(`/api/v1/automations/${RULE_OWN}`, jsonRequest("GET"))).status, 404);
  assert.equal((await app.request(`/api/v1/automations/${RULE_OWN}`, jsonRequest("DELETE"))).status, 404);
});

test("10. GET /:id/runs и /runs: только свои строки журнала; чужое правило → 404", async () => {
  const state = fakeState({
    rules: [
      { id: RULE_OWN, owner_id: USER, title: "Моё" },
      { id: RULE_OTHER, owner_id: OTHER, title: "Чужое" },
    ],
    runs: [
      { id: RUN_1, rule_id: RULE_OWN, owner_id: USER, trigger_code: "time.daily_at", dedupe_key: "k1", status: "done", result: [] },
      { id: RUN_2, rule_id: RULE_OWN, owner_id: USER, trigger_code: "time.daily_at", dedupe_key: "k2", status: "skipped", result: [] },
      { id: "d1000000-0000-4000-8000-000000000003", rule_id: RULE_OTHER, owner_id: OTHER, trigger_code: "time.daily_at", dedupe_key: "k3", status: "done", result: [] },
    ],
  });
  const app = await composeApp(state);
  const response = await app.request(`/api/v1/automations/${RULE_OWN}/runs`, jsonRequest("GET"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.data.items.map((row) => row.id).sort(), [RUN_1, RUN_2].sort());
  assert.equal(body.data.rule_id, RULE_OWN);

  const allOwn = await app.request("/api/v1/automations/runs", jsonRequest("GET"));
  assert.equal(allOwn.status, 200);
  assert.deepEqual((await allOwn.json()).data.items.map((row) => row.id).sort(), [RUN_1, RUN_2].sort());

  assert.equal((await app.request(`/api/v1/automations/${RULE_OTHER}/runs`, jsonRequest("GET"))).status, 404);
  const badQuery = await app.request("/api/v1/automations/runs?rule_id=not-a-uuid", jsonRequest("GET"));
  assert.equal(badQuery.status, 422);
});

test("11. таблицы нет (42P01) → 503 DB_UNAVAILABLE, не 500", async () => {
  const rulesMissing = fakeState({ missing: ["automation_rules"] });
  const app = await composeApp(rulesMissing);
  const list = await app.request("/api/v1/automations", jsonRequest("GET"));
  assert.equal(list.status, 503);
  assert.equal((await list.json()).error.code, "DB_UNAVAILABLE");

  const create = await app.request("/api/v1/automations", jsonRequest("POST", validRule()));
  assert.equal(create.status, 503);
  assert.equal((await create.json()).error.code, "DB_UNAVAILABLE");

  const runsMissing = fakeState({ missing: ["automation_runs"] });
  const runsApp = await composeApp(runsMissing);
  const runs = await runsApp.request("/api/v1/automations/runs", jsonRequest("GET"));
  assert.equal(runs.status, 503);
  assert.equal((await runs.json()).error.code, "DB_UNAVAILABLE");
});

test("12. без токена → 401 UNAUTHORIZED", async () => {
  const state = fakeState();
  const app = await composeApp(state);
  const response = await app.request("/api/v1/automations", jsonRequest("GET", undefined, { token: null }));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.code, "UNAUTHORIZED");
});

test("13. preview возвращает план действий и ничего не пишет в БД", async () => {
  const state = fakeState({
    rules: [
      {
        id: RULE_OWN,
        owner_id: USER,
        title: "После теста",
        trigger: { code: "event.test_attempt_completed", params: {} },
        conditions: [{ field: "percent", op: "lte", value: 60 }],
        actions: [{ type: "notify.inapp", params: { title: "Тест: {percent}%", body: "Балл {score}", href: "/tests" } }],
        scope: { kind: "self" },
      },
    ],
  });
  const app = await composeApp(state);
  const response = await app.request(`/api/v1/automations/${RULE_OWN}/preview`, jsonRequest("POST", {}));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.writes, false);
  assert.equal(body.data.preview[0].type, "notify.inapp");
  assert.equal(body.data.preview[0].params.href, "/tests");
  assert.equal(state.tables.notifications.length, 0);
  assert.equal(state.tables.automation_runs.length, 0);
});
