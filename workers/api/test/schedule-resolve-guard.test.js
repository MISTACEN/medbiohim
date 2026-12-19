/**
 * У-465: резолвер когорты доступен старосте — канонический путь вне /admin.
 *
 * Поднимается настоящий роутер `src/routes/schedule-resolve.ts` вместе с
 * настоящим `middleware/auth.ts` (requireAuth) и настоящим обработчиком
 * (canResolveCohort → lib/caller-roles). Подменён только край
 * `lib/supabase.ts`: проверка bearer-токена и клиент БД — фейковые.
 *
 * Проверяем поведение, а не текст исходника:
 *  - без токена — 401 на новом пути и на алиасе /admin/…;
 *  - староста группы — 200 (новый путь) и 200 (алиас на один релиз);
 *  - студент без членства старостой — 403, включая неактивную запись старосты;
 *  - admin и teacher (staff) — 200, как и раньше.
 *
 * Run: node --test test/schedule-resolve-guard.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const GROUP = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  code: "МБХ-201",
  name: "МБХ 2 курс 1 поток",
  admission_year: 2025,
  stream: "01",
  course_number: 2,
  is_active: true,
};

const STAROSTA = { id: "11111111-1111-4111-8111-111111111111", email: "starosta@example.test" };
const STUDENT = { id: "22222222-2222-4222-8222-222222222222", email: "student@example.test" };
const ADMIN = { id: "33333333-3333-4333-8333-333333333333", email: "admin@example.test" };
const TEACHER = { id: "44444444-4444-4444-8444-444444444444", email: "teacher@example.test" };

const TOKENS = {
  "starosta-token": STAROSTA,
  "student-token": STUDENT,
  "admin-token": ADMIN,
  "teacher-token": TEACHER,
};

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_RESOLVE__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const user = state.tokens[token];
  if (!user) return null;
  return { user, accessToken: token };
}
export function createUserClient(_env, accessToken) {
  return globalThis.__MBH_RESOLVE__.dbFor(accessToken);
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

/** Мини-клиент Supabase: select → eq* → limit, затем then/maybeSingle. */
function makeDb({ roles, memberships, groups }) {
  function from(table) {
    const query = { table, filters: [], limit: null, head: false };
    const rows = () => {
      if (table === "group_memberships") return memberships;
      if (table === "groups") return groups;
      return [];
    };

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
      const out = matched();
      return { data: out, error: null, count: out.length };
    }

    const api = {
      select(_columns, options) {
        if (options?.head) query.head = true;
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
      maybeSingle() {
        const result = execute();
        return Promise.resolve({ data: (result.data || [])[0] ?? null, error: null });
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
function setup({ rolesByUser = {}, memberships = [], groups = [GROUP] } = {}) {
  const state = {
    tokens: { ...TOKENS },
    dbFor(accessToken) {
      const user = TOKENS[accessToken];
      const roles = user ? rolesByUser[user.id] || [] : [];
      return makeDb({ roles, memberships, groups });
    },
  };
  globalThis.__MBH_RESOLVE__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: scheduleResolve } = await import("../src/routes/schedule-resolve.ts");
    const { registerResolveRoutes } = await import("../src/routes/admin-schedule/01-resolve.ts");
    const alias = new Hono();
    registerResolveRoutes(alias);
    const app = new Hono();
    app.route("/cohort", scheduleResolve);
    app.route("/admin", alias);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path, { token } = {}) {
  const app = await compose();
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await app.request(path, { method: "GET", headers }, {});
  return { status: response.status, body: await response.json() };
}

const PATH = "/cohort/resolve-group?label=" + encodeURIComponent("МБХ 201");
const ALIAS = "/admin/schedule/resolve-group?label=" + encodeURIComponent("МБХ 201");
const STAROSTA_MEMBERSHIP = {
  user_id: STAROSTA.id,
  group_id: GROUP.id,
  role_in_group: "starosta",
  is_active: true,
};

test("без токена: 401 на новом пути и на алиасе /admin/…", async () => {
  setup();
  for (const path of [PATH, ALIAS]) {
    const res = await request(path);
    assert.equal(res.status, 401, path);
    assert.equal(res.body.ok, false);
    assert.equal(res.body.error.code, "UNAUTHORIZED");
  }
});

test("староста группы: 200 на /cohort/resolve-group и на алиасе /admin/…", async () => {
  setup({
    rolesByUser: { [STAROSTA.id]: ["student"] },
    memberships: [STAROSTA_MEMBERSHIP],
  });

  const canonical = await request(PATH, { token: "starosta-token" });
  assert.equal(canonical.status, 200);
  assert.equal(canonical.body.ok, true);
  assert.equal(canonical.body.data.match?.id, GROUP.id);
  assert.equal(canonical.body.data.reason, "ok");

  const alias = await request(ALIAS, { token: "starosta-token" });
  assert.equal(alias.status, 200);
  assert.equal(alias.body.ok, true);
  assert.equal(alias.body.data.match?.id, GROUP.id);
});

test("студент (не староста): 403, данные групп не отдаются; неактивный староста — тоже 403", async () => {
  setup({ rolesByUser: { [STUDENT.id]: ["student"] } });
  for (const path of [PATH, ALIAS]) {
    const res = await request(path, { token: "student-token" });
    assert.equal(res.status, 403, path);
    assert.equal(res.body.ok, false);
    assert.equal(res.body.error.code, "FORBIDDEN");
    assert.equal(res.body.data, undefined);
  }

  setup({
    rolesByUser: { [STUDENT.id]: ["student"] },
    memberships: [{ ...STAROSTA_MEMBERSHIP, user_id: STUDENT.id, is_active: false }],
  });
  const inactive = await request(PATH, { token: "student-token" });
  assert.equal(inactive.status, 403);
  assert.equal(inactive.body.error.code, "FORBIDDEN");
});

test("admin и teacher (staff): 200, как и раньше", async () => {
  setup({
    rolesByUser: { [ADMIN.id]: ["admin"], [TEACHER.id]: ["teacher"] },
  });
  for (const token of ["admin-token", "teacher-token"]) {
    const res = await request(PATH, { token });
    assert.equal(res.status, 200, token);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.data.match?.id, GROUP.id);
  }
});

test("староста без label: 422 VALIDATION_ERROR (гард пройден, валидация работает)", async () => {
  setup({
    rolesByUser: { [STAROSTA.id]: ["student"] },
    memberships: [STAROSTA_MEMBERSHIP],
  });
  const res = await request("/cohort/resolve-group", { token: "starosta-token" });
  assert.equal(res.status, 422);
  assert.equal(res.body.ok, false);
  assert.equal(res.body.error.code, "VALIDATION_ERROR");
});
