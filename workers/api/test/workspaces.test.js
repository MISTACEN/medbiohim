/**
 * OS-CAT-07 / OS-PERSONAL-SPACE — контракт каркаса рабочих пространств.
 *
 * Тест поднимает настоящий Hono-роут `src/routes/workspaces.ts` с фейковым
 * Supabase (как остальные контрактные тесты workers/api/test): реальная БД не
 * участвует. Таблица `workspaces` в прод-БД ещё не создана (черновик
 * database/migrations/20261221draft_workspaces.sql), маршрут не зарегистрирован
 * в src/index.ts — тест проверяет сам каркас: CRUD, доступ, элементы-ссылки.
 *
 * Проверки:
 *  1. создание личного пространства: 201, owner_id = текущий пользователь;
 *     валидация 422 и дубль «одно личное на пользователя» → 409;
 *  2. чтение: свои + групповые своих активных групп; чужое личное → 404;
 *  3. групповое пространство: участник группы читает, но писать может только
 *     владелец/staff; создание без членства → 403, преподаватель может;
 *  4. элементы: ссылка (http/https) и объект (item_id), валидация, дубль 409,
 *     порядок sort_order, правка и удаление; в чужое пространство → 404;
 *  5. PATCH/DELETE пространства: владелец или staff; чужое → 404; невалидный
 *     id → 422; аноним → 401.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const GROUP = "a1000000-0000-4000-8000-000000000002";
const GROUP2 = "a1000000-0000-4000-8000-000000000003";
const SUBJECT = "b2000000-0000-4000-8000-000000000003";
const WS_OWN = "c1000000-0000-4000-8000-000000000001";
const WS_OTHER = "c1000000-0000-4000-8000-000000000002";
const WS_GROUP = "c1000000-0000-4000-8000-000000000003";
const WS_GROUP2 = "c1000000-0000-4000-8000-000000000004";
const TOKEN = "student-token";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_WORKSPACES__;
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

const nowIso = () => new Date().toISOString();

/** Мини-двойник Supabase: фильтры eq/in, порядок, limit, insert/update/delete, уникальность. */
function makeDb(tables) {
  return {
    from(tableName) {
      const ctx = { table: tableName, op: "select", payload: null, filters: [], orders: [], limit: null };
      const rowsOf = () => (tables[ctx.table] || (tables[ctx.table] = []));

      const matches = (row) =>
        ctx.filters.every(([kind, column, value]) => {
          if (kind === "eq") return String(row[column] ?? "") === String(value ?? "");
          if (kind === "in") return (value || []).map(String).includes(String(row[column] ?? ""));
          return true;
        });

      const isDuplicate = (candidate) => {
        const rows = rowsOf();
        if (ctx.table === "workspaces") {
          if (candidate.kind === "personal") {
            return rows.some((r) => r.kind === "personal" && r.owner_id === candidate.owner_id);
          }
          if (candidate.kind === "subject" && candidate.subject_id) {
            return rows.some(
              (r) => r.kind === "subject" && r.owner_id === candidate.owner_id && r.subject_id === candidate.subject_id,
            );
          }
          if (candidate.plan_position_id) {
            return rows.some((r) => r.owner_id === candidate.owner_id && r.plan_position_id === candidate.plan_position_id);
          }
          return false;
        }
        if (ctx.table === "workspace_items") {
          if (candidate.item_id) {
            return rows.some(
              (r) =>
                r.workspace_id === candidate.workspace_id &&
                r.item_type === candidate.item_type &&
                r.item_id === candidate.item_id,
            );
          }
          if (candidate.item_type === "link" && candidate.text) {
            return rows.some(
              (r) =>
                r.workspace_id === candidate.workspace_id &&
                r.item_type === "link" &&
                String(r.text || "").trim().toLowerCase() === String(candidate.text).trim().toLowerCase(),
            );
          }
        }
        return false;
      };

      const exec = () => {
        const rows = rowsOf();
        if (ctx.op === "insert") {
          const row = {
            id: globalThis.crypto.randomUUID(),
            created_at: nowIso(),
            updated_at: nowIso(),
            ...ctx.payload,
          };
          if (isDuplicate(row)) {
            return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
          }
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
            const av = typeof a[column] === "number" ? a[column] : String(a[column] ?? "");
            const bv = typeof b[column] === "number" ? b[column] : String(b[column] ?? "");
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

function fakeState({ workspaces = [], items = [], memberships = [], roles = [], user = USER } = {}) {
  const stamp = nowIso();
  const state = {
    user: { id: user, email: "student@example.com" },
    tokens: [TOKEN],
    tables: {
      workspaces: workspaces.map((row) => ({
        settings: {},
        created_at: stamp,
        updated_at: stamp,
        subject_id: null,
        plan_position_id: null,
        group_id: null,
        ...row,
      })),
      workspace_items: items.map((row) => ({
        created_at: stamp,
        updated_at: stamp,
        sort_order: 0,
        text: null,
        ...row,
      })),
      group_memberships: memberships.map((row) => ({ is_active: true, ...row })),
      user_roles: roles.map((code) => ({ user_id: user, roles: { code } })),
    },
  };
  state.db = makeDb(state.tables);
  return state;
}

async function composeApp(state) {
  globalThis.__MBH_WORKSPACES__ = state;
  const { default: workspaces } = await import("../src/routes/workspaces.ts");
  const app = new Hono();
  app.route("/api/v1/workspaces", workspaces);
  return app;
}

function jsonRequest(method, body, { token = TOKEN } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
}

test("создание личного пространства: 201, владелец — текущий пользователь; 422 на мусор и 409 на дубль", async () => {
  const state = fakeState();
  const app = await composeApp(state);

  const created = await app.request("/api/v1/workspaces", jsonRequest("POST", { kind: "personal", title: "  Моё  " }));
  assert.equal(created.status, 201);
  const createdBody = await created.json();
  assert.equal(createdBody.ok, true);
  assert.equal(createdBody.data.workspace.owner_id, USER, "владелец — из сессии, не из тела");
  assert.equal(createdBody.data.workspace.kind, "personal");
  assert.equal(createdBody.data.workspace.title, "Моё");
  assert.deepEqual(createdBody.data.workspace.settings, {});

  const duplicate = await app.request("/api/v1/workspaces", jsonRequest("POST", { kind: "personal", title: "Второе" }));
  assert.equal(duplicate.status, 409, "одно личное пространство на пользователя");
  assert.equal((await duplicate.json()).error.code, "CONFLICT");

  for (const bad of [
    { kind: "personal", title: "   " },
    { kind: "unknown", title: "x" },
    { kind: "subject", title: "Химия" },
    { kind: "group", title: "Без группы" },
    { kind: "personal", title: "С привязкой", group_id: GROUP },
    { kind: "personal", title: "x", settings: ["not", "object"] },
  ]) {
    const response = await app.request("/api/v1/workspaces", jsonRequest("POST", bad));
    assert.equal(response.status, 422, JSON.stringify(bad));
    assert.equal((await response.json()).error.code, "VALIDATION_ERROR");
  }
  assert.equal(state.tables.workspaces.length, 1, "невалидные запросы не пишут в БД");
});

test("чтение: свои + групповые своих активных групп; чужое личное — 404", async () => {
  const state = fakeState({
    workspaces: [
      { id: WS_OWN, owner_id: USER, kind: "personal", title: "Моё" },
      { id: WS_OTHER, owner_id: OTHER, kind: "personal", title: "Чужое" },
      { id: WS_GROUP, owner_id: OTHER, kind: "group", title: "Группа 201", group_id: GROUP },
      { id: WS_GROUP2, owner_id: OTHER, kind: "group", title: "Чужая группа", group_id: GROUP2 },
    ],
    memberships: [{ user_id: USER, group_id: GROUP }],
  });
  const app = await composeApp(state);

  const list = await app.request("/api/v1/workspaces", jsonRequest("GET"));
  assert.equal(list.status, 200);
  const ids = (await list.json()).data.items.map((row) => row.id).sort();
  assert.deepEqual(ids, [WS_OWN, WS_GROUP].sort(), "только свои и групповые своих активных групп");

  assert.equal((await app.request(`/api/v1/workspaces/${WS_OTHER}`, jsonRequest("GET"))).status, 404);
  assert.equal((await app.request(`/api/v1/workspaces/${WS_GROUP2}`, jsonRequest("GET"))).status, 404);

  const groupView = await app.request(`/api/v1/workspaces/${WS_GROUP}`, jsonRequest("GET"));
  assert.equal(groupView.status, 200);
  assert.equal((await groupView.json()).data.workspace.id, WS_GROUP);

  const badId = await app.request("/api/v1/workspaces/not-a-uuid", jsonRequest("GET"));
  assert.equal(badId.status, 422);
});

test("групповое пространство: участник читает, но писать может только владелец/staff; создание без членства — 403", async () => {
  const memberState = fakeState({
    workspaces: [{ id: WS_GROUP, owner_id: OTHER, kind: "group", title: "Группа 201", group_id: GROUP }],
    memberships: [{ user_id: USER, group_id: GROUP }],
  });
  const memberApp = await composeApp(memberState);

  const read = await memberApp.request(`/api/v1/workspaces/${WS_GROUP}`, jsonRequest("GET"));
  assert.equal(read.status, 200, "участник группы видит групповое пространство");

  const writeByMember = await memberApp.request(
    `/api/v1/workspaces/${WS_GROUP}/items`,
    jsonRequest("POST", { item_type: "link", text: "https://example.com/a" }),
  );
  assert.equal(writeByMember.status, 403, "состав меняет владелец или преподаватель");
  assert.equal((await writeByMember.json()).error.code, "FORBIDDEN");

  const createInOwnGroup = await memberApp.request(
    "/api/v1/workspaces",
    jsonRequest("POST", { kind: "group", title: "Коллоквиум 1", group_id: GROUP }),
  );
  assert.equal(createInOwnGroup.status, 201);
  assert.equal((await createInOwnGroup.json()).data.workspace.owner_id, USER);

  const createInForeignGroup = await memberApp.request(
    "/api/v1/workspaces",
    jsonRequest("POST", { kind: "group", title: "Чужая", group_id: GROUP2 }),
  );
  assert.equal(createInForeignGroup.status, 403);

  const teacherState = fakeState({ roles: ["teacher"] });
  const teacherApp = await composeApp(teacherState);
  const teacherCreate = await teacherApp.request(
    "/api/v1/workspaces",
    jsonRequest("POST", { kind: "group", title: "Для группы", group_id: GROUP2 }),
  );
  assert.equal(teacherCreate.status, 201, "преподаватель может создать пространство группы без членства");
});

test("элементы: ссылка и объект, валидация, дубль 409, порядок sort_order, правка и удаление", async () => {
  const state = fakeState({
    workspaces: [
      { id: WS_OWN, owner_id: USER, kind: "personal", title: "Моё" },
      { id: WS_OTHER, owner_id: OTHER, kind: "personal", title: "Чужое" },
    ],
  });
  const app = await composeApp(state);

  const link = await app.request(
    `/api/v1/workspaces/${WS_OWN}/items`,
    jsonRequest("POST", { item_type: "link", text: "https://example.com/lecture", sort_order: 0 }),
  );
  assert.equal(link.status, 201);
  const linkBody = await link.json();
  assert.equal(linkBody.data.item.item_type, "link");
  assert.equal(linkBody.data.item.item_id, null);

  const linkDuplicate = await app.request(
    `/api/v1/workspaces/${WS_OWN}/items`,
    jsonRequest("POST", { item_type: "link", text: "  https://EXAMPLE.com/lecture " }),
  );
  assert.equal(linkDuplicate.status, 409, "та же ссылка не дублируется");

  for (const bad of [
    { item_type: "link", text: "javascript:alert(1)" },
    { item_type: "link", text: "https://example.com/x", item_id: "abc" },
    { item_type: "note" },
    { item_type: "magic", item_id: "x" },
    { item_type: "note", item_id: "n-1", sort_order: -1 },
  ]) {
    const response = await app.request(`/api/v1/workspaces/${WS_OWN}/items`, jsonRequest("POST", bad));
    assert.equal(response.status, 422, JSON.stringify(bad));
  }

  const note = await app.request(
    `/api/v1/workspaces/${WS_OWN}/items`,
    jsonRequest("POST", { item_type: "note", item_id: "note-123", text: "Подпись", sort_order: 5 }),
  );
  assert.equal(note.status, 201);
  const noteId = (await note.json()).data.item.id;

  const noteDuplicate = await app.request(
    `/api/v1/workspaces/${WS_OWN}/items`,
    jsonRequest("POST", { item_type: "note", item_id: "note-123" }),
  );
  assert.equal(noteDuplicate.status, 409);

  const listBefore = await app.request(`/api/v1/workspaces/${WS_OWN}/items`, jsonRequest("GET"));
  assert.equal(listBefore.status, 200);
  assert.deepEqual(
    (await listBefore.json()).data.items.map((row) => row.item_type),
    ["link", "note"],
    "порядок по sort_order",
  );

  const linkId = linkBody.data.item.id;
  const reorder = await app.request(
    `/api/v1/workspaces/${WS_OWN}/items/${linkId}`,
    jsonRequest("PATCH", { sort_order: 10 }),
  );
  assert.equal(reorder.status, 200);
  const listAfter = await app.request(`/api/v1/workspaces/${WS_OWN}/items`, jsonRequest("GET"));
  assert.equal((await listAfter.json()).data.items[0].id, noteId, "после правки порядка заметка первая");

  const noteEdit = await app.request(
    `/api/v1/workspaces/${WS_OWN}/items/${noteId}`,
    jsonRequest("PATCH", { text: "not-a-url" }),
  );
  assert.equal(noteEdit.status, 200, "у заметки подпись — свободный текст");

  const badLinkUrl = await app.request(
    `/api/v1/workspaces/${WS_OWN}/items/${linkId}`,
    jsonRequest("PATCH", { text: "ftp://example.com" }),
  );
  assert.equal(badLinkUrl.status, 422, "ссылка обязана остаться http(s) URL");

  const foreignAdd = await app.request(
    `/api/v1/workspaces/${WS_OTHER}/items`,
    jsonRequest("POST", { item_type: "note", item_id: "note-123" }),
  );
  assert.equal(foreignAdd.status, 404, "в чужое пространство — 404");

  const removed = await app.request(`/api/v1/workspaces/${WS_OWN}/items/${noteId}`, jsonRequest("DELETE"));
  assert.equal(removed.status, 200);
  assert.equal((await removed.json()).data.deleted, true);
  const removedAgain = await app.request(`/api/v1/workspaces/${WS_OWN}/items/${noteId}`, jsonRequest("DELETE"));
  assert.equal(removedAgain.status, 404);
});

test("PATCH/DELETE пространства: владелец или staff; чужое — 404; аноним — 401", async () => {
  const state = fakeState({
    workspaces: [
      { id: WS_OWN, owner_id: USER, kind: "personal", title: "Моё" },
      { id: WS_OTHER, owner_id: OTHER, kind: "personal", title: "Чужое" },
    ],
  });
  const app = await composeApp(state);

  const renamed = await app.request(`/api/v1/workspaces/${WS_OWN}`, jsonRequest("PATCH", { title: "Новое имя" }));
  assert.equal(renamed.status, 200);
  assert.equal((await renamed.json()).data.workspace.title, "Новое имя");

  const badBind = await app.request(`/api/v1/workspaces/${WS_OWN}`, jsonRequest("PATCH", { subject_id: SUBJECT }));
  assert.equal(badBind.status, 422, "личное пространство нельзя привязать к предмету");

  const emptyPatch = await app.request(`/api/v1/workspaces/${WS_OWN}`, jsonRequest("PATCH", {}));
  assert.equal(emptyPatch.status, 422);

  assert.equal((await app.request(`/api/v1/workspaces/${WS_OTHER}`, jsonRequest("PATCH", { title: "Чужое" }))).status, 404);
  assert.equal((await app.request(`/api/v1/workspaces/${WS_OTHER}`, jsonRequest("DELETE"))).status, 404);

  const anonymous = await app.request("/api/v1/workspaces", jsonRequest("GET", undefined, { token: null }));
  assert.equal(anonymous.status, 401);
  assert.equal((await anonymous.json()).error.code, "UNAUTHORIZED");

  const deleted = await app.request(`/api/v1/workspaces/${WS_OWN}`, jsonRequest("DELETE"));
  assert.equal(deleted.status, 200);
  assert.equal((await deleted.json()).data.deleted, true);
  assert.equal((await app.request(`/api/v1/workspaces/${WS_OWN}`, jsonRequest("GET"))).status, 404);

  const adminState = fakeState({
    roles: ["admin"],
    workspaces: [{ id: WS_OTHER, owner_id: OTHER, kind: "personal", title: "Чужое" }],
  });
  const adminApp = await composeApp(adminState);
  const adminEdit = await adminApp.request(`/api/v1/workspaces/${WS_OTHER}`, jsonRequest("PATCH", { title: "Проверено" }));
  assert.equal(adminEdit.status, 200, "staff (admin) может править пространство");
});
