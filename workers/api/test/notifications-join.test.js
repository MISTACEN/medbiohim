/**
 * У-650: заявка в группу → уведомление старосте(ам), решение → уведомление студенту.
 *
 * Поднимаются настоящие роутеры `src/routes/staff.ts` и `src/routes/block8.ts`
 * с настоящей логикой уведомлений (`src/lib/notifications.ts`). Подменены
 * только `middleware/auth.ts` (кто пришёл) и `lib/supabase.ts` (фейковая БД),
 * поэтому проверяется и HTTP-ответ, и строки, реально попавшие в `notifications`.
 *
 * Run: node --test test/notifications-join.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const APPLICANT = "11111111-1111-4111-8111-111111111111";
const STAROSTA1 = "22222222-2222-4222-8222-222222222222";
const STAROSTA2 = "33333333-3333-4333-8333-333333333333";
const OTHER_STUDENT = "44444444-4444-4444-8444-444444444444";
const GROUP = "a1000000-0000-4000-8000-000000000001";
const GROUP2 = "a1000000-0000-4000-8000-000000000002";
const REQUEST_ID = "c1000000-0000-4000-8000-000000000001";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_NOTIF__;
  const token = String(c.req.header("Authorization") || "").replace(/^Bearer\\s+/, "");
  const user = state.tokens[token];
  if (!user) return c.json({ ok: false, error: { code: "UNAUTHORIZED" } }, 401);
  c.set("user", user);
  c.set("accessToken", token);
  c.set("supabase", state.db);
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_NOTIF__.db; }
export function createUserClient() { return globalThis.__MBH_NOTIF__.db; }
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() { return null; }
export function isConfigured() { return true; }
export async function verifyBearerUser() { return null; }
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
    if (url.endsWith("/middleware/auth.ts")) return { format: "module", source: AUTH_STUB, shortCircuit: true };
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

let nextSeq = 0;
const newId = () => `bbbbbbbb-bbbb-4bbb-8bbb-${String(++nextSeq).padStart(12, "0")}`;

function makeDb(state) {
  const rows = (table) => (state.tables[table] ||= []);

  function from(table) {
    const query = { table, filters: [], limit: null, action: "select", pending: null, patch: null };

    function matches(row) {
      for (const filter of query.filters) {
        if (filter.type === "eq") {
          if (String(row?.[filter.column]) !== String(filter.value)) return false;
        } else if (filter.type === "is") {
          const value = row?.[filter.column];
          if (filter.value === null ? value !== null && value !== undefined : value !== filter.value) return false;
        } else if (filter.type === "in") {
          const set = new Set(filter.values.map((value) => String(value)));
          if (!set.has(String(row?.[filter.column]))) return false;
        } else if (filter.type === "contains") {
          const payload = row?.[filter.column] || {};
          for (const [key, value] of Object.entries(filter.value)) {
            if (JSON.stringify(payload?.[key]) !== JSON.stringify(value)) return false;
          }
        }
      }
      return true;
    }

    function execute() {
      if (query.action === "insert") {
        if (state.failInsert?.[table]) return { data: null, error: state.failInsert[table] };
        const list = (Array.isArray(query.pending) ? query.pending : [query.pending]).map((row) => ({
          id: row.id ?? newId(),
          created_at: row.created_at ?? new Date().toISOString(),
          ...row,
        }));
        if (table === "group_join_requests") {
          for (const row of list) {
            const duplicate = rows(table).some(
              (existing) => String(existing.group_id) === String(row.group_id) && String(existing.user_id) === String(row.user_id)
            );
            if (duplicate) return { data: null, error: { code: "23505", message: "duplicate key value" } };
          }
        }
        rows(table).push(...list);
        return { data: list, error: null };
      }
      if (query.action === "update") {
        const target = rows(table).filter(matches);
        for (const row of target) Object.assign(row, query.patch);
        return { data: target, error: null };
      }
      let out = rows(table).filter(matches);
      if (typeof query.limit === "number") out = out.slice(0, query.limit);
      return { data: out, error: null };
    }

    const api = {
      select() {
        return api;
      },
      insert(value) {
        query.action = "insert";
        query.pending = value;
        return api;
      },
      update(patch) {
        query.action = "update";
        query.patch = patch;
        return api;
      },
      eq(column, value) {
        query.filters.push({ type: "eq", column, value });
        return api;
      },
      is(column, value) {
        query.filters.push({ type: "is", column, value });
        return api;
      },
      in(column, values) {
        query.filters.push({ type: "in", column, values });
        return api;
      },
      contains(column, value) {
        query.filters.push({ type: "contains", column, value });
        return api;
      },
      order() {
        return api;
      },
      limit(value) {
        query.limit = value;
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

function setup({ requests = [] } = {}) {
  const state = {
    tokens: {
      "applicant-token": { id: APPLICANT, email: "ivanov@example.test" },
      "starosta-token": { id: STAROSTA1, email: "starosta@example.test" },
      "student-token": { id: OTHER_STUDENT, email: "student@example.test" },
    },
    tables: {
      groups: [
        { id: GROUP, name: "Группа 101", code: "101", is_active: true },
        { id: GROUP2, name: "Группа без старосты", code: "102", is_active: true },
      ],
      group_memberships: [
        { id: "m-1", group_id: GROUP, user_id: STAROSTA1, role_in_group: "starosta", is_active: true },
        { id: "m-2", group_id: GROUP, user_id: STAROSTA2, role_in_group: "starosta", is_active: true },
        { id: "m-3", group_id: GROUP, user_id: OTHER_STUDENT, role_in_group: "student", is_active: true },
        { id: "m-4", group_id: GROUP2, user_id: OTHER_STUDENT, role_in_group: "student", is_active: true },
      ],
      users: [
        { id: APPLICANT, full_name: "Иванов Иван", display_name: null, email: "ivanov@example.test" },
      ],
      group_join_requests: requests.map((row) => ({ ...row })),
      user_roles: [],
      roles: [],
      notifications: [],
    },
    failInsert: null,
  };
  state.db = makeDb(state);
  globalThis.__MBH_NOTIF__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const [{ default: staff }, { default: block8 }] = await Promise.all([
      import("../src/routes/staff.ts"),
      import("../src/routes/block8.ts"),
    ]);
    const app = new Hono();
    app.route("/staff", staff);
    app.route("/", block8);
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
    {}
  );
  return { status: response.status, body: await response.json() };
}

test("заявка в группу: староста(ы) получают in-app уведомление kind=group_join", async () => {
  const state = setup();
  const created = await request(`/staff/groups/${GROUP}/join-requests`, {
    method: "POST",
    token: "applicant-token",
    body: { message: "Перевёлся из другой группы" },
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.created, true);

  const requestRow = state.tables.group_join_requests[0];
  assert.ok(requestRow?.id, "заявка сохранена");
  const notifications = state.tables.notifications;
  assert.equal(notifications.length, 2, "по одному уведомлению каждому старосте");
  assert.deepEqual(notifications.map((row) => row.user_id).sort(), [STAROSTA1, STAROSTA2].sort());
  for (const row of notifications) {
    assert.equal(row.kind, "group_join");
    assert.equal(row.title, "Новая заявка в группу");
    assert.equal(row.href, "/group");
    assert.match(row.body, /Иванов Иван/);
    assert.match(row.body, /«Группа 101»/);
    assert.match(row.body, /Перевёлся из другой группы/);
    assert.equal(row.payload.event, "join_request");
    assert.equal(row.payload.group_id, GROUP);
    assert.equal(row.payload.request_id, requestRow.id);
    assert.equal(row.payload.key, `join-request:${requestRow.id}`);
  }
  assert.ok(!notifications.some((row) => row.user_id === OTHER_STUDENT), "рядовой студент не уведомляется");
});

test("повторная заявка (23505) → 409 и новых уведомлений нет", async () => {
  const state = setup();
  const first = await request(`/staff/groups/${GROUP}/join-requests`, {
    method: "POST",
    token: "applicant-token",
    body: {},
  });
  assert.equal(first.status, 201);
  assert.equal(state.tables.notifications.length, 2);

  const repeat = await request(`/staff/groups/${GROUP}/join-requests`, {
    method: "POST",
    token: "applicant-token",
    body: {},
  });
  assert.equal(repeat.status, 409);
  assert.equal(repeat.body.error.code, "ALREADY_REQUESTED");
  assert.equal(state.tables.notifications.length, 2, "повтор не добавил уведомлений");
});

test("в группе нет старост — заявка создаётся, уведомлений никому", async () => {
  const state = setup();
  const created = await request(`/staff/groups/${GROUP2}/join-requests`, {
    method: "POST",
    token: "applicant-token",
    body: {},
  });
  assert.equal(created.status, 201);
  assert.equal(state.tables.notifications.length, 0);
});

test("сбой вставки уведомления не ломает создание заявки", async () => {
  const state = setup();
  state.failInsert = { notifications: { message: "boom" } };
  const created = await request(`/staff/groups/${GROUP}/join-requests`, {
    method: "POST",
    token: "applicant-token",
    body: {},
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.created, true);
  assert.equal(state.tables.group_join_requests.length, 1);
});

test("block8 decide approve: студенту уходит уведомление kind=group_join об одобрении", async () => {
  const state = setup({
    requests: [{ id: REQUEST_ID, group_id: GROUP, user_id: APPLICANT, status: "pending" }],
  });
  const decided = await request(`/groups/join-requests/${REQUEST_ID}/decide`, {
    method: "POST",
    token: "starosta-token",
    body: { decision: "approve" },
  });
  assert.equal(decided.status, 200);
  assert.equal(decided.body.data.status, "approved");
  assert.equal(state.tables.group_join_requests[0].status, "approved");

  assert.equal(state.tables.notifications.length, 1);
  const [notice] = state.tables.notifications;
  assert.equal(notice.user_id, APPLICANT);
  assert.equal(notice.kind, "group_join");
  assert.equal(notice.title, "Заявка в группу одобрена");
  assert.equal(notice.body, "Решение старосты группы");
  assert.equal(notice.href, "/");
  assert.equal(notice.payload.event, "join_decision");
  assert.equal(notice.payload.approved, true);
});

test("block8 decide reject: причина старосты попадает в уведомление студенту", async () => {
  const state = setup({
    requests: [{ id: REQUEST_ID, group_id: GROUP, user_id: APPLICANT, status: "pending" }],
  });
  const decided = await request(`/groups/join-requests/${REQUEST_ID}/decide`, {
    method: "POST",
    token: "starosta-token",
    body: { decision: "reject", note: "не тот поток" },
  });
  assert.equal(decided.status, 200);
  assert.equal(decided.body.data.status, "rejected");
  const [notice] = state.tables.notifications;
  assert.equal(notice.user_id, APPLICANT);
  assert.equal(notice.title, "Заявка в группу отклонена");
  assert.equal(notice.body, "не тот поток");
  assert.equal(notice.payload.approved, false);
});

test("block8 decide: рядовой студент получает 403 и уведомлений не создаёт", async () => {
  const state = setup({
    requests: [{ id: REQUEST_ID, group_id: GROUP, user_id: APPLICANT, status: "pending" }],
  });
  const denied = await request(`/groups/join-requests/${REQUEST_ID}/decide`, {
    method: "POST",
    token: "student-token",
    body: { decision: "approve" },
  });
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error.code, "FORBIDDEN");
  assert.equal(state.tables.group_join_requests[0].status, "pending");
  assert.equal(state.tables.notifications.length, 0);
});

test("block8 decide: уже рассмотренная заявка → 409 и без повторного уведомления", async () => {
  const state = setup({
    requests: [{ id: REQUEST_ID, group_id: GROUP, user_id: APPLICANT, status: "approved" }],
  });
  const repeat = await request(`/groups/join-requests/${REQUEST_ID}/decide`, {
    method: "POST",
    token: "starosta-token",
    body: { decision: "approve" },
  });
  assert.equal(repeat.status, 409);
  assert.equal(repeat.body.error.code, "ALREADY_DECIDED");
  assert.equal(state.tables.notifications.length, 0);
});

test("block8 decide: сбой вставки уведомления не отменяет сохранённое решение", async () => {
  const state = setup({
    requests: [{ id: REQUEST_ID, group_id: GROUP, user_id: APPLICANT, status: "pending" }],
  });
  state.failInsert = { notifications: { message: "boom" } };
  const decided = await request(`/groups/join-requests/${REQUEST_ID}/decide`, {
    method: "POST",
    token: "starosta-token",
    body: { decision: "approve" },
  });
  assert.equal(decided.status, 200);
  assert.equal(decided.body.data.status, "approved");
  assert.equal(state.tables.group_join_requests[0].status, "approved");
});
