/**
 * У-463: админ-guard'ы сведены к lib/permissions.
 *
 * Поведенческие проверки по классам маршрутов: настоящие `middleware/auth.ts`,
 * `lib/permissions.ts`, `routes/admin/shared.ts`, `routes/admin-parity/shared.ts`,
 * `routes/admin-database.ts`, `routes/admin-account.ts`,
 * `routes/admin-schedule.ts` и `routes/admin-workshop-convert.ts`.
 * Подменён только край `lib/supabase.ts` (bearer-токен, пользовательский и
 * служебный клиенты — фейковые).
 *
 * Матрица (семантика не расширена):
 *  - strict admin (STRICT_ADMINS / ADMIN_ONLY / requireAdmin / admin-schedule /
 *    admin-account / admin-database): admin 200, moderator 403, teacher 403,
 *    student 403, гость 401;
 *  - admin+moderator (MANAGERS / CONTENT_MODERATORS / workshop-конвертация):
 *    admin и moderator допущены, teacher 403, student 403, гость 401.
 *
 * Run: node --test test/admin-guards.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const ADMIN = { id: "22222222-2222-4222-8222-222222222222", email: "admin@example.test" };
const MODERATOR = { id: "44444444-4444-4444-8444-444444444444", email: "moderator@example.test" };
const TEACHER = { id: "33333333-3333-4333-8333-333333333333", email: "teacher@example.test" };
const STUDENT = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.test" };

const ADMIN_TOKEN = "admin-token";
const MODERATOR_TOKEN = "moderator-token";
const TEACHER_TOKEN = "teacher-token";
const STUDENT_TOKEN = "student-token";

const ROLES_BY_TOKEN = {
  [ADMIN_TOKEN]: ["admin"],
  [MODERATOR_TOKEN]: ["moderator"],
  [TEACHER_TOKEN]: ["teacher"],
  [STUDENT_TOKEN]: ["student"],
};

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_GUARDS__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const user = state.tokens[token];
  if (!user) return null;
  return { user, accessToken: token };
}
export function createUserClient(_env, accessToken) {
  return globalThis.__MBH_GUARDS__.userDbFor(accessToken);
}
export function createServiceClient() {
  return null;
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

function makeDb({ roles = [], kind, state, error = null }) {
  function from(table) {
    const query = { table, filters: [], pending: null };

    function execute() {
      state.queries.push({ kind, table });
      if (table === "user_roles") {
        if (error) return { data: null, error: { message: error } };
        // PostgREST отдаёт `roles(code)` и объектом, и массивом — оба вида.
        return {
          data: roles.map((code, index) => ({ roles: index % 2 === 0 ? { code } : [{ code }] })),
          error: null,
        };
      }
      if (error) return { data: null, error: { message: error } };
      return { data: [], error: null };
    }

    const api = {
      select() { return api; },
      eq(column, value) { query.filters.push([column, value]); return api; },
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

function setup({ error = null } = {}) {
  const state = {
    tokens: {
      [ADMIN_TOKEN]: ADMIN,
      [MODERATOR_TOKEN]: MODERATOR,
      [TEACHER_TOKEN]: TEACHER,
      [STUDENT_TOKEN]: STUDENT,
    },
    rolesByToken: ROLES_BY_TOKEN,
    queries: [],
    error,
    userDbFor(accessToken) {
      return makeDb({
        roles: state.rolesByToken[accessToken] || [],
        kind: `user:${accessToken}`,
        state,
        error,
      });
    },
  };
  globalThis.__MBH_GUARDS__ = state;
  return state;
}

let modulesPromise = null;
async function modules() {
  if (!modulesPromise) {
    const [auth, permissions, adminShared, parityShared, dbRoute, accountRoute, scheduleRoute, convertRoute] = await Promise.all([
      import("../src/middleware/auth.ts"),
      import("../src/lib/permissions.ts"),
      import("../src/routes/admin/shared.ts"),
      import("../src/routes/admin-parity/shared.ts"),
      import("../src/routes/admin-database.ts"),
      import("../src/routes/admin-account.ts"),
      import("../src/routes/admin-schedule.ts"),
      import("../src/routes/admin-workshop-convert.ts"),
    ]);
    modulesPromise = Promise.resolve({ auth, permissions, adminShared, parityShared, dbRoute, accountRoute, scheduleRoute, convertRoute });
  }
  return modulesPromise;
}

function errorCode(body) {
  return body?.error?.code ?? body?.body?.error?.code;
}

async function request(app, path, { method = "GET", token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await app.request(
    path,
    { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) },
    // У-464: деструктивные маршруты под fail-closed guard'ом (APP_ENV не задан =
    // прод), а этот файл проверяет ролевую матрицу — задаём явный dev.
    { APP_ENV: "development" },
  );
  const text = await response.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { status: response.status, body: parsed };
}

/** Собирает приложение с одним маршрутом на реальном requireAuth + gate. */
async function gateApp(sharedModule, allowed) {
  setup();
  const { requireAuth } = await import("../src/middleware/auth.ts");
  const { gate } = sharedModule;
  const app = new Hono();
  app.get("/probe", requireAuth, async (c) => {
    const ok = allowed === undefined ? await gate(c) : await gate(c, allowed);
    if (!ok) return c.res;
    return c.json({ ok: true });
  });
  return app;
}

function assertStrictMatrix(app, { adminStatus = 200 } = {}) {
  return (async () => {
    const guest = await request(app, "/probe");
    assert.equal(guest.status, 401, "гость: 401");
    for (const [name, token] of [["teacher", TEACHER_TOKEN], ["student", STUDENT_TOKEN], ["moderator", MODERATOR_TOKEN]]) {
      const res = await request(app, "/probe", { token });
      assert.equal(res.status, 403, `${name}: 403`);
      assert.equal(res.body.ok, false);
      assert.equal(res.body.error.code, "FORBIDDEN");
    }
    const admin = await request(app, "/probe", { token: ADMIN_TOKEN });
    assert.equal(admin.status, adminStatus, "admin: допущен");
  })();
}

test("lib/permissions: единая матрица ролей и контекстные хелперы isAdmin/requireAdmin", async () => {
  const { permissions } = await modules();
  assert.equal(permissions.canAdminister(["admin"]), true);
  for (const role of ["moderator", "teacher", "student"]) {
    assert.equal(permissions.canAdminister([role]), false, `${role}: не администратор`);
  }
  assert.equal(permissions.canAdminister(["teacher", "moderator"]), false, "набор ролей без admin не даёт прав");

  // workshop.moderate — ровно admin и moderator (teacher/student не получают).
  assert.equal(permissions.hasCapability(["admin"], "workshop.moderate"), true);
  assert.equal(permissions.hasCapability(["moderator"], "workshop.moderate"), true);
  assert.equal(permissions.hasCapability(["teacher"], "workshop.moderate"), false);
  assert.equal(permissions.hasCapability(["student"], "workshop.moderate"), false);

  setup();
  const { requireAuth } = await import("../src/middleware/auth.ts");
  const app = new Hono();
  app.get("/is-admin", requireAuth, async (c) => {
    return c.json({ ok: true, admin: await permissions.isAdmin(c) });
  });
  const admin = await request(app, "/is-admin", { token: ADMIN_TOKEN });
  assert.equal(admin.body.admin, true);
  const teacher = await request(app, "/is-admin", { token: TEACHER_TOKEN });
  assert.equal(teacher.body.admin, false);
  const moderator = await request(app, "/is-admin", { token: MODERATOR_TOKEN });
  assert.equal(moderator.body.admin, false);
  const guest = await request(app, "/is-admin");
  assert.equal(guest.status, 401);
});

test("lib/permissions: сбой чтения ролей — fail-closed (isAdmin false, requireAdmin 503)", async () => {
  const { permissions } = await modules();
  setup({ error: "db down" });
  const { requireAuth } = await import("../src/middleware/auth.ts");
  const app = new Hono();
  app.get("/is-admin", requireAuth, async (c) => c.json({ ok: true, admin: await permissions.isAdmin(c) }));
  app.get("/need-admin", requireAuth, async (c) => {
    if (!(await permissions.requireAdmin(c))) return c.res;
    return c.json({ ok: true });
  });

  const isAdminRes = await request(app, "/is-admin", { token: ADMIN_TOKEN });
  assert.equal(isAdminRes.status, 200);
  assert.equal(isAdminRes.body.admin, false, "isAdmin fail-closed");

  const need = await request(app, "/need-admin", { token: ADMIN_TOKEN });
  assert.equal(need.status, 503);
  assert.equal(need.body.error.code, "ROLE_CHECK_UNAVAILABLE");
});

test("admin/shared: gate по STRICT_ADMINS — только admin", async () => {
  const { adminShared } = await modules();
  const app = await gateApp(adminShared, adminShared.STRICT_ADMINS);
  await assertStrictMatrix(app);
});

test("admin/shared: gate по MANAGERS и CONTENT_MODERATORS — admin и moderator", async () => {
  const { adminShared } = await modules();
  for (const allowed of [adminShared.MANAGERS, adminShared.CONTENT_MODERATORS]) {
    const app = await gateApp(adminShared, allowed);
    const guest = await request(app, "/probe");
    assert.equal(guest.status, 401);
    for (const [name, token] of [["teacher", TEACHER_TOKEN], ["student", STUDENT_TOKEN]]) {
      const res = await request(app, "/probe", { token });
      assert.equal(res.status, 403, `${name}: 403`);
    }
    for (const [name, token] of [["admin", ADMIN_TOKEN], ["moderator", MODERATOR_TOKEN]]) {
      const res = await request(app, "/probe", { token });
      assert.equal(res.status, 200, `${name}: допущен (${allowed.join("/")})`);
    }
  }
});

test("admin-parity/shared: gate по умолчанию — только admin", async () => {
  const { parityShared } = await modules();
  const app = await gateApp(parityShared);
  await assertStrictMatrix(app);
});

test("admin-database: requireAdmin (middleware-класс) — admin 200, teacher/student/moderator 403, гость 401", async () => {
  const { dbRoute } = await modules();
  const app = new Hono();
  app.route("/", dbRoute.default);
  setup();
  for (const [name, token] of [["teacher", TEACHER_TOKEN], ["student", STUDENT_TOKEN], ["moderator", MODERATOR_TOKEN]]) {
    const res = await request(app, "/connections", { token });
    assert.equal(res.status, 403, `${name}: 403`);
    assert.equal(res.body.error.code, "FORBIDDEN");
  }
  const guest = await request(app, "/connections");
  assert.equal(guest.status, 401);
  const admin = await request(app, "/connections", { token: ADMIN_TOKEN });
  assert.equal(admin.status, 200);
  assert.equal(admin.body.ok, true);
});

test("admin-account: ручной sweep — teacher/student/moderator 403, гость 401, admin проходит guard (503 без service_role)", async () => {
  const { accountRoute } = await modules();
  const app = new Hono();
  app.route("/", accountRoute.default);
  setup();
  const guest = await request(app, "/account-deletion/sweep", { method: "POST", body: { dry_run: true } });
  assert.equal(guest.status, 401);
  for (const [name, token] of [["teacher", TEACHER_TOKEN], ["student", STUDENT_TOKEN], ["moderator", MODERATOR_TOKEN]]) {
    const res = await request(app, "/account-deletion/sweep", { method: "POST", token, body: { dry_run: true } });
    assert.equal(res.status, 403, `${name}: 403`);
    assert.equal(res.body.error.code, "FORBIDDEN");
  }
  const admin = await request(app, "/account-deletion/sweep", { method: "POST", token: ADMIN_TOKEN, body: { dry_run: true } });
  assert.equal(admin.status, 503, "admin прошёл requireAdminRole, дальше честный 503 без service_role");
  assert.equal(admin.body.error.code, "SWEEP_NOT_CONFIGURED");
});

test("admin-schedule: isAdmin — admin 200, teacher/student/moderator 403, гость 401", async () => {
  const { scheduleRoute } = await modules();
  const app = new Hono();
  app.route("/", scheduleRoute.default);
  setup();
  const path = "/schedule/versions/11111111-1111-4111-8111-111111111111";
  const guest = await request(app, path);
  assert.equal(guest.status, 401);
  for (const [name, token] of [["teacher", TEACHER_TOKEN], ["student", STUDENT_TOKEN], ["moderator", MODERATOR_TOKEN]]) {
    const res = await request(app, path, { token });
    assert.equal(res.status, 403, `${name}: 403`);
    assert.equal(errorCode(res.body), "FORBIDDEN");
  }
  const admin = await request(app, path, { token: ADMIN_TOKEN });
  assert.equal(admin.status, 200, "admin проходит guard и получает пустую историю версий");
  assert.equal(admin.body.ok, true);
});

test("admin-workshop-convert: isModerator — admin и moderator допущены, teacher/student 403, гость 401", async () => {
  const { convertRoute } = await modules();
  const app = new Hono();
  app.route("/", convertRoute.default);
  setup();
  const path = "/workshop-questions/11111111-1111-4111-8111-111111111111/draft";
  const guest = await request(app, path);
  assert.equal(guest.status, 401);
  for (const [name, token] of [["teacher", TEACHER_TOKEN], ["student", STUDENT_TOKEN]]) {
    const res = await request(app, path, { token });
    assert.equal(res.status, 403, `${name}: 403`);
    assert.equal(errorCode(res.body), "FORBIDDEN");
  }
  for (const [name, token] of [["admin", ADMIN_TOKEN], ["moderator", MODERATOR_TOKEN]]) {
    const res = await request(app, path, { token });
    assert.equal(res.status, 404, `${name}: guard пройден, элемента нет → 404`);
    assert.equal(errorCode(res.body), "NOT_FOUND");
  }
});
