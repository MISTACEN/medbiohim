/**
 * OS-CAT-02: контракт /api/v1/group-library (библиотека группы).
 *
 * Поднимается настоящий роутер `src/routes/group-library.ts` + настоящий
 * requireAuth; подменён только край `lib/supabase.ts`. Фейковая БД повторяет
 * форму таблиц и вложенных связей PostgREST (`group_library_*`).
 *
 * Проверяем поведение по правилам `group-library-rules.ts`:
 *  - свой/группа/чужой/личный получатель/блокировка в списке;
 *  - фильтры group_id и subject;
 *  - создание (1..N групп, listing/download_policy, получатели);
 *  - PATCH старостой vs соуправляющим vs чужим;
 *  - soft delete автором/staff, запрет старосте;
 *  - shares add/remove + инвариант «только получатели»;
 *  - managers/blocks и запрет блокировать автора;
 *  - download по download_policy (403 участнику, 200 управляющему).
 *
 * Run: node --test test/group-library-route.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const G1 = "11111111-1111-4111-8111-111111111111";
const G2 = "22222222-2222-4222-8222-222222222222";
const M1 = "33333333-3333-4333-8333-333333333333";
const FILE1 = "44444444-4444-4444-8444-444444444444";
const SUB1 = "55555555-5555-4555-8555-555555555555";

const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CLASSMATE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const STRANGER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const RECIPIENT = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const BLOCKED = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const STAROSTA = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const ADMIN = "99999999-9999-4999-8999-999999999999";

const TOKEN_OWNER = "token-owner";
const TOKEN_CLASSMATE = "token-classmate";
const TOKEN_STRANGER = "token-stranger";
const TOKEN_RECIPIENT = "token-recipient";
const TOKEN_BLOCKED = "token-blocked";
const TOKEN_STAROSTA = "token-starosta";
const TOKEN_ADMIN = "token-admin";

const TOKENS = {
  [TOKEN_OWNER]: OWNER,
  [TOKEN_CLASSMATE]: CLASSMATE,
  [TOKEN_STRANGER]: STRANGER,
  [TOKEN_RECIPIENT]: RECIPIENT,
  [TOKEN_BLOCKED]: BLOCKED,
  [TOKEN_STAROSTA]: STAROSTA,
  [TOKEN_ADMIN]: ADMIN,
};

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_GL__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const userId = state?.tokens?.[token];
  if (!userId) return null;
  return { user: { id: userId, email: userId + "@example.test" }, accessToken: token };
}
export function createUserClient() { return globalThis.__MBH_GL__.db; }
export function createServiceClient() { return globalThis.__MBH_GL__.service ? globalThis.__MBH_GL__.db : null; }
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
        /* fall through to real resolver */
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

/** Мини-клиент Supabase: select/insert/update/delete + фильтры + вложенные связи. */
function makeDb(state) {
  const tables = state.tables;
  const rows = (table) => (tables[table] ||= []);

  function decorate(table, row) {
    if (table === "group_library_materials") {
      const id = String(row.id);
      return {
        ...row,
        group_library_material_groups: rows("group_library_material_groups")
          .filter((item) => String(item.material_id) === id)
          .map((item) => ({ group_id: item.group_id })),
        group_library_shares: rows("group_library_shares")
          .filter((item) => String(item.material_id) === id)
          .map((item) => ({ recipient_id: item.recipient_id })),
        group_library_managers: rows("group_library_managers")
          .filter((item) => String(item.material_id) === id)
          .map((item) => ({ user_id: item.user_id })),
        group_library_blocks: rows("group_library_blocks")
          .filter((item) => String(item.material_id) === id)
          .map((item) => ({ user_id: item.user_id })),
      };
    }
    if (table === "group_memberships" && row.groups === undefined) {
      const group = rows("groups").find((item) => String(item.id) === String(row.group_id));
      return { ...row, groups: group ? { is_active: group.is_active !== false } : null };
    }
    return { ...row };
  }

  function from(table) {
    const filters = [];
    let mode = "select";
    let limit = null;
    let orderSpec = null;
    let payload = null;

    function matches(row) {
      return filters.every(([kind, column, value]) => {
        if (kind === "eq") return String(row?.[column]) === String(value);
        if (kind === "is") return value === null ? row?.[column] === null || row?.[column] === undefined : row?.[column] === value;
        if (kind === "in") return (value || []).map(String).includes(String(row?.[column]));
        return true;
      });
    }

    function execute() {
      state.queries.push({ table, mode });
      if (state.error && (state.error === true || state.error[table])) {
        return { data: null, error: { message: "fake db error", code: "XX000" } };
      }
      const list = rows(table);
      if (mode === "select") {
        let out = list.filter(matches);
        if (orderSpec) {
          const { column, ascending } = orderSpec;
          out = out.slice().sort((a, b) => {
            const left = String(a?.[column] ?? "");
            const right = String(b?.[column] ?? "");
            return left < right ? (ascending ? -1 : 1) : left > right ? (ascending ? 1 : -1) : 0;
          });
        }
        if (typeof limit === "number") out = out.slice(0, limit);
        return { data: out.map((row) => decorate(table, row)), error: null };
      }
      if (mode === "insert") {
        const items = Array.isArray(payload) ? payload : [payload];
        const created = [];
        for (const item of items) {
          const row = { ...item };
          if (table === "group_library_materials") {
            row.id ||= crypto.randomUUID();
            row.created_at ||= new Date().toISOString();
            row.updated_at ||= row.created_at;
            row.deleted_at ??= null;
          }
          list.push(row);
          created.push(row);
        }
        return { data: created.map((row) => decorate(table, row)), error: null };
      }
      if (mode === "update") {
        const matched = list.filter(matches);
        for (const row of matched) Object.assign(row, payload);
        return { data: matched.map((row) => decorate(table, row)), error: null };
      }
      const matched = list.filter(matches);
      for (const row of matched) {
        const index = list.indexOf(row);
        if (index >= 0) list.splice(index, 1);
      }
      return { data: matched.map((row) => decorate(table, row)), error: null };
    }

    const api = {
      select() {
        return api;
      },
      insert(value) {
        mode = "insert";
        payload = value;
        return api;
      },
      update(value) {
        mode = "update";
        payload = value;
        return api;
      },
      delete() {
        mode = "delete";
        return api;
      },
      eq(column, value) {
        filters.push(["eq", column, value]);
        return api;
      },
      is(column, value) {
        filters.push(["is", column, value]);
        return api;
      },
      in(column, values) {
        filters.push(["in", column, values]);
        return api;
      },
      order(column, options) {
        orderSpec = { column, ascending: options?.ascending !== false };
        return api;
      },
      limit(value) {
        limit = value;
        return api;
      },
      single() {
        const result = execute();
        const list = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
        return Promise.resolve({ data: list[0] ?? null, error: result.error });
      },
      maybeSingle() {
        const result = execute();
        const list = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
        return Promise.resolve({ data: list[0] ?? null, error: result.error });
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve(execute()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }

  return { from };
}

function baseTables() {
  return {
    groups: [
      { id: G1, is_active: true },
      { id: G2, is_active: true },
    ],
    group_memberships: [
      { user_id: OWNER, group_id: G1, role_in_group: "student", is_active: true, groups: { is_active: true } },
      { user_id: CLASSMATE, group_id: G1, role_in_group: "student", is_active: true, groups: { is_active: true } },
      { user_id: RECIPIENT, group_id: G1, role_in_group: "student", is_active: true, groups: { is_active: true } },
      { user_id: BLOCKED, group_id: G1, role_in_group: "student", is_active: true, groups: { is_active: true } },
      { user_id: STAROSTA, group_id: G1, role_in_group: "starosta", is_active: true, groups: { is_active: true } },
      { user_id: STRANGER, group_id: G2, role_in_group: "student", is_active: true, groups: { is_active: true } },
    ],
    user_roles: [
      { user_id: OWNER, roles: { code: "student" } },
      { user_id: CLASSMATE, roles: { code: "student" } },
      { user_id: STRANGER, roles: { code: "student" } },
      { user_id: RECIPIENT, roles: { code: "student" } },
      { user_id: BLOCKED, roles: { code: "student" } },
      { user_id: STAROSTA, roles: { code: "student" } },
      { user_id: ADMIN, roles: { code: "admin" } },
    ],
    group_library_materials: [
      {
        id: M1,
        owner_id: OWNER,
        file_id: FILE1,
        title: "Конспект по ферментам",
        listing: "group",
        download_policy: "viewers",
        created_at: "2026-12-20T10:00:00.000Z",
        updated_at: "2026-12-20T10:00:00.000Z",
        deleted_at: null,
      },
    ],
    group_library_material_groups: [{ material_id: M1, group_id: G1, published_by: OWNER }],
    group_library_shares: [],
    group_library_managers: [],
    group_library_blocks: [],
    files: [
      {
        id: FILE1,
        original_name: "konspekt.pdf",
        mime_type: "application/pdf",
        size_bytes: 1234,
        object_key: `users/${OWNER}/konspekt.pdf`,
        status: "active",
      },
    ],
    subjects: [{ id: SUB1, slug: "biochemistry", is_active: true }],
    materials: [{ id: "66666666-6666-4666-8666-666666666666", subject_id: SUB1, file_id: FILE1 }],
  };
}

let appPromise = null;
async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const mod = await import("../src/routes/group-library.ts");
      const app = new Hono();
      app.route("/api/v1/group-library", mod.default);
      return app;
    })();
  }
  return appPromise;
}

async function compose(overrides = {}) {
  const tables = baseTables();
  for (const [table, value] of Object.entries(overrides)) {
    tables[table] = typeof value === "function" ? value(tables[table]) : value;
  }
  const state = { tables, tokens: { ...TOKENS }, queries: [], error: null, service: false };
  state.db = makeDb(state);
  globalThis.__MBH_GL__ = state;
  return { app: await getApp(), state };
}

const ENV = { SUPABASE_URL: "https://proj.supabase.co" };

function call(app, path, { method = "GET", token = TOKEN_OWNER, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const suffix = path === "/" ? "" : path.startsWith("/?") ? path.slice(1) : path;
  return app.request(
    `/api/v1/group-library${suffix}`,
    { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined },
    ENV,
  );
}

const withFetch = async (handler, fn) => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = handler;
  try {
    return await fn();
  } finally {
    globalThis.fetch = realFetch;
  }
};

test("01 GET /: без токена 401; автор и участник группы видят материал, чужой — нет", async () => {
  const { app } = await compose();
  const anon = await call(app, "/", { token: null });
  assert.equal(anon.status, 401);

  for (const token of [TOKEN_OWNER, TOKEN_CLASSMATE]) {
    const res = await call(app, "/", { token });
    assert.equal(res.status, 200);
    const payload = await res.json();
    assert.equal(payload.ok, true);
    assert.equal(payload.data.items.length, 1);
    const item = payload.data.items[0];
    assert.equal(item.id, M1);
    assert.equal(item.ownerId, OWNER);
    assert.equal(item.fileId, FILE1);
    assert.deepEqual(item.groupIds, [G1]);
    assert.deepEqual(item.access, { listing: "group", download: "viewers", coManagerUserIds: [], blockedUserIds: [] });
  }

  const foreign = await call(app, "/", { token: TOKEN_STRANGER });
  assert.equal(foreign.status, 200);
  assert.deepEqual((await foreign.json()).data.items, []);
});

test("02 GET /: фильтры group_id и subject (slug/id)", async () => {
  const { app } = await compose();

  const byGroup = await call(app, `/?group_id=${G1}`, { token: TOKEN_OWNER });
  assert.equal((await byGroup.json()).data.items.length, 1);
  const otherGroup = await call(app, `/?group_id=${G2}`, { token: TOKEN_OWNER });
  assert.deepEqual((await otherGroup.json()).data.items, []);

  const bySlug = await call(app, "/?subject_slug=biochemistry", { token: TOKEN_OWNER });
  assert.equal((await bySlug.json()).data.items.length, 1);
  const bySubjectId = await call(app, `/?subject_id=${SUB1}`, { token: TOKEN_OWNER });
  assert.equal((await bySubjectId.json()).data.items.length, 1);
  const missing = await call(app, "/?subject_slug=unknown", { token: TOKEN_OWNER });
  assert.deepEqual((await missing.json()).data.items, []);
});

test("03 личный получатель: POST /:id/shares открывает материал в режиме recipients", async () => {
  const { app, state } = await compose({
    group_library_materials: (rows) => rows.map((row) => ({ ...row, listing: "recipients" })),
  });

  // В режиме «только получатели» однокурсник без личного доступа не видит.
  let res = await call(app, "/", { token: TOKEN_CLASSMATE });
  assert.deepEqual((await res.json()).data.items, []);

  res = await call(app, `/${M1}/shares`, {
    method: "POST",
    token: TOKEN_OWNER,
    body: { user_id: RECIPIENT },
  });
  assert.equal(res.status, 200);
  const shared = await res.json();
  assert.deepEqual(shared.data.added, [RECIPIENT]);
  assert.equal(state.tables.group_library_shares.length, 1);
  assert.equal(state.tables.group_library_shares[0].recipient_id, RECIPIENT);

  res = await call(app, "/", { token: TOKEN_RECIPIENT });
  const items = (await res.json()).data.items;
  assert.equal(items.length, 1);
  assert.deepEqual(items[0].sharedWithUserIds, [RECIPIENT]);

  // Повторное добавление идемпотентно.
  res = await call(app, `/${M1}/shares`, {
    method: "POST",
    token: TOKEN_OWNER,
    body: { user_id: RECIPIENT },
  });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data.added, []);
  assert.equal(state.tables.group_library_shares.length, 1);

  // Получатель не в группе материала — отказ правила.
  res = await call(app, `/${M1}/shares`, {
    method: "POST",
    token: TOKEN_OWNER,
    body: { user_id: STRANGER },
  });
  assert.equal(res.status, 422);
  assert.equal((await res.json()).error.code, "RECIPIENT_NOT_IN_GROUP");
});

test("04 блокировка: POST /:id/blocks скрывает материал от участника, автора блокировать нельзя", async () => {
  const { app, state } = await compose();

  let res = await call(app, "/", { token: TOKEN_BLOCKED });
  assert.equal((await res.json()).data.items.length, 1);

  res = await call(app, `/${M1}/blocks`, {
    method: "POST",
    token: TOKEN_OWNER,
    body: { user_id: BLOCKED },
  });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data.added, [BLOCKED]);
  assert.equal(state.tables.group_library_blocks.length, 1);

  res = await call(app, "/", { token: TOKEN_BLOCKED });
  assert.deepEqual((await res.json()).data.items, []);

  res = await call(app, `/${M1}/download`, { token: TOKEN_BLOCKED });
  assert.equal(res.status, 404);

  res = await call(app, `/${M1}/blocks`, {
    method: "POST",
    token: TOKEN_OWNER,
    body: { user_id: OWNER },
  });
  assert.equal(res.status, 422);
  assert.equal((await res.json()).error.code, "OWNER_BLOCKED");

  // Рядовой участник не управляет доступом.
  res = await call(app, `/${M1}/blocks`, {
    method: "POST",
    token: TOKEN_CLASSMATE,
    body: { user_id: STRANGER },
  });
  assert.equal(res.status, 403);
});

test("05 староста: PATCH управляет материалом, но DELETE запрещён; чужой не видит материал", async () => {
  const { app, state } = await compose();

  let res = await call(app, `/${M1}`, {
    method: "PATCH",
    token: TOKEN_STAROSTA,
    body: { title: "Обновлённое название", download_policy: "managers" },
  });
  assert.equal(res.status, 200);
  const patched = (await res.json()).data.item;
  assert.equal(patched.title, "Обновлённое название");
  assert.equal(patched.access.listing, "group");
  assert.equal(patched.access.download, "managers");
  assert.equal(state.tables.group_library_materials[0].title, "Обновлённое название");
  assert.equal(state.tables.group_library_materials[0].download_policy, "managers");

  res = await call(app, `/${M1}`, { method: "DELETE", token: TOKEN_STAROSTA });
  assert.equal(res.status, 403);

  res = await call(app, `/${M1}`, {
    method: "PATCH",
    token: TOKEN_CLASSMATE,
    body: { title: "Не моё" },
  });
  assert.equal(res.status, 403);

  res = await call(app, `/${M1}`, {
    method: "PATCH",
    token: TOKEN_STRANGER,
    body: { title: "Не видно" },
  });
  assert.equal(res.status, 404);
});

test("06 staff (admin): видит чужой материал и делает мягкое удаление", async () => {
  const { app, state } = await compose();

  let res = await call(app, "/", { token: TOKEN_ADMIN });
  assert.equal((await res.json()).data.items.length, 1);

  res = await call(app, `/${M1}`, { method: "DELETE", token: TOKEN_ADMIN });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).data.deleted, true);
  assert.ok(state.tables.group_library_materials[0].deleted_at, "мягкое удаление ставит deleted_at");
  assert.equal(state.tables.group_library_materials[0].file_id, FILE1, "строка и файл остаются");

  res = await call(app, "/", { token: TOKEN_OWNER });
  assert.deepEqual((await res.json()).data.items, []);

  res = await call(app, `/${M1}`, { method: "DELETE", token: TOKEN_OWNER });
  assert.equal(res.status, 404);
});

test("07 POST /: создание в 1..N групп; чужой 403; listing recipients требует получателя", async () => {
  const { app, state } = await compose();

  let res = await call(app, "/", {
    method: "POST",
    token: TOKEN_OWNER,
    body: {
      title: "Новый конспект",
      file_id: FILE1,
      group_ids: [G1],
      listing: "group",
      download_policy: "viewers",
    },
  });
  assert.equal(res.status, 201);
  const created = (await res.json()).data.item;
  assert.equal(created.ownerId, OWNER);
  assert.equal(created.title, "Новый конспект");
  assert.deepEqual(created.groupIds, [G1]);
  assert.equal(state.tables.group_library_materials.length, 2);
  assert.equal(state.tables.group_library_material_groups.length, 2);

  res = await call(app, "/", {
    method: "POST",
    token: TOKEN_STRANGER,
    body: { title: "Чужая группа", group_ids: [G1] },
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error.code, "NOT_ALLOWED");

  res = await call(app, "/", {
    method: "POST",
    token: TOKEN_OWNER,
    body: { title: "Без групп", group_ids: [] },
  });
  assert.equal(res.status, 422);
  assert.equal((await res.json()).error.code, "EMPTY_TARGETS");

  res = await call(app, "/", {
    method: "POST",
    token: TOKEN_OWNER,
    body: { title: "Только получателям", group_ids: [G1], listing: "recipients" },
  });
  assert.equal(res.status, 422);
  assert.equal((await res.json()).error.code, "RECIPIENTS_REQUIRED");

  res = await call(app, "/", {
    method: "POST",
    token: TOKEN_OWNER,
    body: {
      title: "Только получателям",
      group_ids: [G1],
      listing: "recipients",
      recipient_user_ids: [CLASSMATE],
    },
  });
  assert.equal(res.status, 201);
  const personal = (await res.json()).data.item;
  assert.equal(personal.access.listing, "recipients");
  assert.deepEqual(personal.sharedWithUserIds, [CLASSMATE]);
  assert.equal(
    state.tables.group_library_shares.filter((row) => row.material_id === personal.id).length,
    1,
    "получатель сохранён в group_library_shares",
  );
});

test("08 DELETE /:id/shares/:userId: снятие получателя и инвариант последнего получателя", async () => {
  const { app, state } = await compose({
    group_library_materials: (rows) => rows.map((row) => ({ ...row, listing: "recipients" })),
    group_library_shares: [{ material_id: M1, recipient_id: RECIPIENT, shared_by: OWNER }],
  });

  let res = await call(app, `/${M1}/shares/${RECIPIENT}`, { method: "DELETE", token: TOKEN_OWNER });
  assert.equal(res.status, 422);
  assert.equal((await res.json()).error.code, "RECIPIENTS_REQUIRED");
  assert.equal(state.tables.group_library_shares.length, 1);

  res = await call(app, `/${M1}/shares`, {
    method: "POST",
    token: TOKEN_OWNER,
    body: { user_id: CLASSMATE },
  });
  assert.equal(res.status, 200);

  res = await call(app, `/${M1}/shares/${RECIPIENT}`, { method: "DELETE", token: TOKEN_OWNER });
  assert.equal(res.status, 200);
  const payload = await res.json();
  assert.equal(payload.data.removed, true);
  assert.deepEqual(payload.data.item.sharedWithUserIds, [CLASSMATE]);
  assert.equal(state.tables.group_library_shares.length, 1);

  res = await call(app, `/${M1}/shares/${RECIPIENT}`, { method: "DELETE", token: TOKEN_OWNER });
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error.code, "SHARE_NOT_FOUND");

  res = await call(app, `/${M1}/shares/${CLASSMATE}`, { method: "DELETE", token: TOKEN_CLASSMATE });
  assert.equal(res.status, 403);
});

test("09 соуправляющий: PATCH названия можно, доступ и запреты — нельзя; owner не manager", async () => {
  const { app, state } = await compose();

  let res = await call(app, `/${M1}/managers`, {
    method: "POST",
    token: TOKEN_OWNER,
    body: { user_id: CLASSMATE },
  });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data.added, [CLASSMATE]);
  assert.equal(state.tables.group_library_managers.length, 1);

  res = await call(app, `/${M1}`, {
    method: "PATCH",
    token: TOKEN_CLASSMATE,
    body: { title: "Правка соуправляющего" },
  });
  assert.equal(res.status, 200);

  res = await call(app, `/${M1}`, {
    method: "PATCH",
    token: TOKEN_CLASSMATE,
    body: { download_policy: "managers" },
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error.code, "NOT_A_MANAGER");

  res = await call(app, `/${M1}/blocks`, {
    method: "POST",
    token: TOKEN_CLASSMATE,
    body: { user_id: BLOCKED },
  });
  assert.equal(res.status, 403);

  res = await call(app, `/${M1}/managers`, {
    method: "POST",
    token: TOKEN_OWNER,
    body: { user_id: OWNER },
  });
  assert.equal(res.status, 422);
  assert.equal((await res.json()).error.code, "OWNER_ALREADY_MANAGER");
});

test("10 GET /:id/download: managers-only — участник 403, управляющий 200; viewers — участник 200", async () => {
  const { app } = await compose({
    group_library_materials: (rows) => rows.map((row) => ({ ...row, download_policy: "managers" })),
  });

  let res = await call(app, `/${M1}/download`, { token: TOKEN_CLASSMATE });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error.code, "DOWNLOAD_FORBIDDEN");

  const served = await withFetch(
    async (input) =>
      String(input).startsWith("https://b8a4f9f853fa.blob.upstash.io/users/")
        ? new Response("PDF-BYTES", { status: 200, headers: { "content-type": "application/octet-stream" } })
        : new Response("not found", { status: 404 }),
    async () => {
      const response = await call(app, `/${M1}/download`, { token: TOKEN_OWNER });
      return {
        status: response.status,
        text: await response.text(),
        type: response.headers.get("content-type"),
        resolver: response.headers.get("x-mbh-file-resolver"),
      };
    },
  );
  assert.equal(served.status, 200);
  assert.equal(served.text, "PDF-BYTES");
  assert.equal(served.type, "application/pdf");
  assert.equal(served.resolver, "group-library-public-v1");

  // Политика viewers — тот же участник получает файл.
  res = await call(app, `/${M1}`, {
    method: "PATCH",
    token: TOKEN_OWNER,
    body: { download_policy: "viewers" },
  });
  assert.equal(res.status, 200);

  const allowed = await withFetch(
    async () =>
      new Response("PDF-BYTES", { status: 200, headers: { "content-type": "application/pdf" } }),
    async () => {
      const response = await call(app, `/${M1}/download`, { token: TOKEN_CLASSMATE });
      return { status: response.status, text: await response.text() };
    },
  );
  assert.equal(allowed.status, 200);
  assert.equal(allowed.text, "PDF-BYTES");
});
