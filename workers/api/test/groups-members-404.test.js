/**
 * B-024: GET /groups/:id/members для несуществующей группы.
 *
 * Прод-симптом: админка открывала состав по id, которого уже нет в `groups`,
 * маршрут отдавал 200 и пустой items — интерфейс показывал «в группе 0
 * студентов» вместо честного 404. Тест поднимает настоящий Hono-роут с
 * фейковым Supabase, поэтому проверяет и статус, и то, что список членства
 * вообще не читается для отсутствующей группы.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "admin@example.com" };
const GROUP = "a1000000-0000-4000-8000-000000000002";
const MISSING = "a1000000-0000-4000-8000-0000000000ff";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_GROUPS__;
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

const member = {
  id: "c1000000-0000-4000-8000-000000000001",
  user_id: "22222222-2222-4222-8222-222222222222",
  role_in_group: "student",
  course_override: null,
  groups: { course_number: 2, admission_year: 2025, stream: "1" },
  users: {
    id: "22222222-2222-4222-8222-222222222222",
    email: "student@example.com",
    full_name: "Иванов Иван",
    display_name: null,
    course_number: 2,
    semester: 3,
  },
};

function fakeDb({ groups = [{ id: GROUP, is_active: true }], memberships = [member] } = {}) {
  const state = { user: USER, queries: [] };
  const table = (name) => {
    const filters = {};
    const query = {
      name,
      select() { return query; },
      eq(column, value) { filters[column] = String(value); return query; },
      in() { return query; },
      order() { return query; },
      limit() { return query; },
      maybeSingle() {
        state.queries.push(name);
        if (name === "groups") {
          const found = groups.find((row) => row.id === filters.id) ?? null;
          return Promise.resolve({ data: found, error: null });
        }
        return Promise.resolve({ data: memberships[0] ?? null, error: null });
      },
      then(resolve, reject) {
        state.queries.push(name);
        const rows =
          name === "user_roles"
            ? [{ roles: { code: "admin" } }]
            : name === "group_memberships"
              ? memberships.filter((row) => !filters.group_id || filters.group_id === GROUP)
              : groups;
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
      },
    };
    return query;
  };
  state.db = { from: table };
  return state;
}

async function composeApp(state) {
  globalThis.__MBH_GROUPS__ = state;
  const { default: groups } = await import("../src/routes/groups.ts");
  const app = new Hono();
  app.route("/api/v1/groups", groups);
  return app;
}

test("состав несуществующей группы: 404 и ни одного чтения членства", async () => {
  const state = fakeDb();
  const app = await composeApp(state);

  const response = await app.request(`/api/v1/groups/${MISSING}/members`, {}, {});
  assert.equal(response.status, 404);

  const body = await response.json();
  assert.equal(body.error?.code ?? body.code, "NOT_FOUND");
  assert.ok(state.queries.includes("groups"), "существование группы проверяется");
  assert.ok(
    !state.queries.includes("group_memberships"),
    "для отсутствующей группы состав не запрашивается",
  );
});

test("состав существующей группы: 200 и студенты", async () => {
  const state = fakeDb();
  const app = await composeApp(state);

  const response = await app.request(`/api/v1/groups/${GROUP}/members`, {}, {});
  assert.equal(response.status, 200);

  const body = await response.json();
  assert.equal(body.data.total, 1);
  assert.equal(body.data.items[0].name, "Иванов Иван");
  assert.ok(state.queries.includes("group_memberships"));
});

test("невалидный id остаётся 422 и не ходит в базу", async () => {
  const state = fakeDb();
  const app = await composeApp(state);

  const response = await app.request("/api/v1/groups/not-a-uuid/members", {}, {});
  assert.equal(response.status, 422);
  assert.ok(!state.queries.includes("groups"));
});
