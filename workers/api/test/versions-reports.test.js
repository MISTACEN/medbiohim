/**
 * OS-CAT-06: версии и сообщения об ошибках для /my-lectures, /my-questions, /card-packs.
 *
 * Поднимаются настоящие роутеры (my-lectures.ts, my-questions.ts, card-packs.ts)
 * и настоящий requireAuth; подменён только край lib/supabase.ts. Фейковая БД
 * повторяет форму таблиц PostgREST (site_content, card_packs, card_pack_items,
 * content_versions, content_reports, user_roles).
 *
 * Проверяем:
 *  - снимок версии пишется в существующий журнал content_versions
 *    (table_name = site_content:lectures | site_content:user_questions | card_packs);
 *  - GET /:id/versions — автору и staff, чужому 403;
 *  - POST /:id/versions/restore возвращает снимок и пишет версию restore;
 *  - POST /:id/reports: валидация 422, дубль 409, чужое 403/404;
 *  - без применённой миграции content_reports эндпоинты отдают 503
 *    REPORTS_UNAVAILABLE (а не 500), версии при этом работают;
 *  - GET /reports в card-packs не перехватывается параметрическим GET /:id;
 *  - отказ журнала версий не ломает сохранение контента.
 *
 * Run: node --test test/versions-reports.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { Hono } from "hono";

const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MODERATOR = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const TOKEN_OWNER = "token-owner";
const TOKEN_OTHER = "token-other";
const TOKEN_MODERATOR = "token-moderator";

const TOKENS = {
  [TOKEN_OWNER]: OWNER,
  [TOKEN_OTHER]: OTHER,
  [TOKEN_MODERATOR]: MODERATOR,
};

const LECTURE_OWN = "lec-own0000000001";
const LECTURE_FOREIGN = "lec-foreign000002";
const PACK_OWN_DRAFT = "11111111-1111-4111-8111-111111111111";
const PACK_OTHER_PUBLISHED = "22222222-2222-4222-8222-222222222222";
const PACK_OTHER_DRAFT = "33333333-3333-4333-8333-333333333333";

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_AUDIT__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const userId = state?.tokens?.[authorization.slice(7).trim()];
  if (!userId) return null;
  return { user: { id: userId, email: userId + "@example.test" }, accessToken: "t" };
}
export function createUserClient() { return globalThis.__MBH_AUDIT__.db; }
export function createServiceClient() { return globalThis.__MBH_AUDIT__.service ? globalThis.__MBH_AUDIT__.db : null; }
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
        /* обычный резолвер */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    // card-packs.ts тянет 04-ai.ts → ai/helpers → cns.js → cns-knowledge.json
    // (в wrangler JSON-импорт без атрибута, Node требует его) — отдаём как JS-модуль.
    if (url.endsWith(".json")) {
      const json = readFileSync(fileURLToPath(url), "utf8");
      return { format: "module", source: `export default ${json};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/** Мини-клиент Supabase: select/insert/update/delete, фильтры, порядок, лимит, single/maybeSingle. */
function makeDb(state) {
  const tables = state.tables;
  const rows = (table) => (tables[table] ||= []);
  const clone = (row) => JSON.parse(JSON.stringify(row ?? null));

  function from(table) {
    const filters = [];
    let mode = "select";
    let payload = null;
    let limit = null;
    let orderSpec = null;
    let returning = "*";

    function matches(row) {
      return filters.every(([kind, column, value]) => {
        if (kind === "eq") {
          const cell = row?.[column];
          // jsonb-колонка row_key: PostgREST сравнивает её с JSON-литералом.
          if (cell && typeof cell === "object" && typeof value === "string") {
            try {
              return JSON.stringify(cell) === JSON.stringify(JSON.parse(value));
            } catch {
              return false;
            }
          }
          return String(cell ?? null) === String(value ?? null);
        }
        if (kind === "in") return (value || []).map(String).includes(String(row?.[column]));
        return true;
      });
    }

    function project(list) {
      if (!returning || returning === "*" || returning.includes("(")) return list;
      const names = returning.split(",").map((name) => name.trim()).filter(Boolean);
      return list.map((row) => {
        const out = {};
        for (const name of names) out[name] = row?.[name] ?? null;
        return out;
      });
    }

    function execute() {
      state.queries.push({ table, mode });
      if (state.missing && state.missing[table]) {
        return { data: null, error: { code: "PGRST205", message: `Could not find the table 'public.${table}' in the schema cache` } };
      }
      if (state.error && (state.error === true || state.error[table])) {
        return { data: null, error: { code: "XX000", message: "fake db error" } };
      }
      const list = rows(table);
      if (mode === "select") {
        let out = list.filter(matches);
        if (orderSpec) {
          const { column, ascending } = orderSpec;
          out = out.slice().sort((left, right) => {
            const a = left?.[column];
            const b = right?.[column];
            if (typeof a === "number" && typeof b === "number") return ascending ? a - b : b - a;
            const x = String(a ?? "");
            const y = String(b ?? "");
            return x === y ? 0 : x < y ? (ascending ? -1 : 1) : ascending ? 1 : -1;
          });
        }
        if (typeof limit === "number") out = out.slice(0, limit);
        return { data: out.map(clone), error: null };
      }
      if (mode === "insert") {
        const items = Array.isArray(payload) ? payload : [payload];
        const created = [];
        for (const item of items) {
          const row = clone(item);
          row.id ||= crypto.randomUUID();
          row.created_at ||= new Date().toISOString();
          if (table === "content_reports") {
            row.status ||= "open";
            if (list.some((x) => x.entity === row.entity && x.entity_id === row.entity_id && x.reporter_id === row.reporter_id)) {
              return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint content_reports_uniq" } };
            }
          }
          if (table === "content_versions" && list.some((x) => x.table_name === row.table_name && JSON.stringify(x.row_key) === JSON.stringify(row.row_key) && x.version_no === row.version_no)) {
            return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint content_versions_table_name_row_key_version_no_key" } };
          }
          list.push(row);
          created.push(row);
        }
        return { data: created.map(clone), error: null };
      }
      if (mode === "update") {
        const matched = list.filter(matches);
        for (const row of matched) Object.assign(row, clone(payload));
        return { data: matched.map(clone), error: null };
      }
      const matched = list.filter(matches);
      for (const row of matched) {
        const index = list.indexOf(row);
        if (index >= 0) list.splice(index, 1);
      }
      return { data: matched.map(clone), error: null };
    }

    const api = {
      select(columns) {
        returning = columns ?? "*";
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
        if (result.error) return Promise.resolve({ data: null, error: result.error });
        const list = project(result.data || []);
        if (!list.length) return Promise.resolve({ data: null, error: { code: "PGRST116", message: "no rows" } });
        return Promise.resolve({ data: list[0], error: null });
      },
      maybeSingle() {
        const result = execute();
        if (result.error) return Promise.resolve({ data: null, error: result.error });
        const list = project(result.data || []);
        return Promise.resolve({ data: list[0] ?? null, error: null });
      },
      then(onFulfilled, onRejected) {
        const result = execute();
        const response = result.error ? result : { data: project(result.data || []), error: null };
        return Promise.resolve(response).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return { from };
}

function baseLecture(overrides) {
  return {
    id: LECTURE_OWN,
    title: "Старая лекция",
    subject_slug: "histology",
    topic: "Эпителий",
    body_md: "# Эпителий\n" + "текст ".repeat(40),
    status: "draft",
    created_by: OWNER,
    created_at: "2026-12-20T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

function baseTables() {
  return {
    site_content: [
      { key: "lectures", payload: { items: [baseLecture(), baseLecture({ id: LECTURE_FOREIGN, title: "Чужая лекция", created_by: OTHER })] }, updated_at: "2026-12-20T10:00:00.000Z" },
      { key: "user_questions", payload: { items: [] }, updated_at: "2026-12-20T10:00:00.000Z" },
    ],
    card_packs: [
      { id: PACK_OWN_DRAFT, owner_id: OWNER, title: "Мой черновик", description: "описание", subject_slug: "histology", subject_id: null, source: "user", is_published: false, created_at: "2026-12-20T10:00:00.000Z", updated_at: "2026-12-20T10:00:00.000Z" },
      { id: PACK_OTHER_PUBLISHED, owner_id: OTHER, title: "Чужой опубликованный", description: "", subject_slug: "histology", subject_id: null, source: "user", is_published: true, created_at: "2026-12-20T10:00:00.000Z", updated_at: "2026-12-20T10:00:00.000Z" },
      { id: PACK_OTHER_DRAFT, owner_id: OTHER, title: "Чужой черновик", description: "", subject_slug: "histology", subject_id: null, source: "user", is_published: false, created_at: "2026-12-20T10:00:00.000Z", updated_at: "2026-12-20T10:00:00.000Z" },
    ],
    card_pack_items: [
      { id: "card-1", pack_id: PACK_OWN_DRAFT, front: "Вопрос 1", back: "Ответ 1", image_file_id: null, order_index: 0 },
      { id: "card-2", pack_id: PACK_OWN_DRAFT, front: "Вопрос 2", back: "Ответ 2", image_file_id: null, order_index: 1 },
      { id: "card-3", pack_id: PACK_OTHER_PUBLISHED, front: "Чужой вопрос", back: "Чужой ответ", image_file_id: null, order_index: 0 },
    ],
    content_versions: [],
    content_reports: [],
    user_roles: [
      { user_id: OWNER, roles: { code: "student" } },
      { user_id: OTHER, roles: { code: "student" } },
      { user_id: MODERATOR, roles: { code: "moderator" } },
    ],
    files: [],
  };
}

let appPromise = null;
async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const [lectures, questions, packs] = await Promise.all([
        import("../src/routes/my-lectures.ts"),
        import("../src/routes/my-questions.ts"),
        import("../src/routes/card-packs.ts"),
      ]);
      const app = new Hono();
      app.route("/api/v1/my-lectures", lectures.default);
      app.route("/api/v1/my-questions", questions.default);
      app.route("/api/v1/card-packs", packs.default);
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
  const state = { tables, tokens: { ...TOKENS }, queries: [], error: null, missing: null, service: true };
  state.db = makeDb(state);
  globalThis.__MBH_AUDIT__ = state;
  return { app: await getApp(), state };
}

const ENV = { SUPABASE_URL: "https://proj.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service" };

function call(app, path, { method = "GET", token = TOKEN_OWNER, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  return app.request(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }, ENV);
}

const versionsOf = (state, tableName, entityId) =>
  state.tables.content_versions.filter((row) => row.table_name === tableName && JSON.stringify(row.row_key) === JSON.stringify({ id: entityId }));

// ── /my-lectures ────────────────────────────────────────────────────────────

test("01 my-lectures: создание и правка пишут версии в content_versions, GET /:id/versions отдаёт историю", async () => {
  const { app, state } = await compose();

  const created = await call(app, "/api/v1/my-lectures", { method: "POST", body: { title: "Новая лекция", subject_slug: "histology", body_md: "текст лекции" } });
  assert.equal(created.status, 201);
  const lecture = (await created.json()).data.lecture;
  assert.ok(lecture.id.startsWith("lec-"));

  let rows = versionsOf(state, "site_content:lectures", lecture.id);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].version_no, 1);
  assert.equal(rows[0].source, "create");
  assert.equal(rows[0].actor_user_id, OWNER);
  assert.equal(rows[0].data.title, "Новая лекция");

  const patched = await call(app, `/api/v1/my-lectures/${lecture.id}`, { method: "PATCH", body: { title: "Исправленная лекция", change_note: "поправил заголовок" } });
  assert.equal(patched.status, 200);
  const patchedBody = await patched.json();
  assert.equal(patchedBody.data.version_no, 2);
  assert.equal(patchedBody.data.lecture.title, "Исправленная лекция");

  rows = versionsOf(state, "site_content:lectures", lecture.id);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].version_no, 2);
  assert.equal(rows[1].source, "update");
  assert.equal(rows[1].note, "поправил заголовок");
  assert.equal(rows[1].data.title, "Исправленная лекция");

  const history = await call(app, `/api/v1/my-lectures/${lecture.id}/versions`);
  assert.equal(history.status, 200);
  const data = (await history.json()).data;
  assert.equal(data.total, 2);
  assert.equal(data.current_version, 2);
  assert.deepEqual(data.items.map((item) => item.version_no), [2, 1]);
  assert.equal(data.items[0].title, "Исправленная лекция");
  assert.equal(data.items[0].note, "поправил заголовок");
  assert.equal(data.items[0].data, undefined, "без ?full=1 снимок не отдаётся");
  assert.ok(data.items[0].detail.includes("символ"));

  const full = await call(app, `/api/v1/my-lectures/${lecture.id}/versions?full=1`);
  assert.equal((await full.json()).data.items[0].data.title, "Исправленная лекция");
});

test("02 my-lectures: без токена 401, чужая история и откат 403, неизвестное занятие 404, staff читает историю", async () => {
  const { app, state } = await compose();
  state.tables.content_versions.push({
    id: crypto.randomUUID(), table_name: "site_content:lectures", row_key: { id: LECTURE_OWN }, version_no: 1,
    data: { title: "Старая лекция" }, source: "create", actor_user_id: OWNER, created_at: "2026-12-20T10:00:00.000Z", note: null,
  });

  const anon = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/versions`, { token: null });
  assert.equal(anon.status, 401);

  const foreign = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/versions`, { token: TOKEN_OTHER });
  assert.equal(foreign.status, 403);

  const foreignRestore = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/versions/restore`, { method: "POST", token: TOKEN_OTHER, body: { version_no: 1 } });
  assert.equal(foreignRestore.status, 403);

  const missing = await call(app, "/api/v1/my-lectures/lec-nope/versions");
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error.code, "NOT_FOUND");

  const staff = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/versions`, { token: TOKEN_MODERATOR });
  assert.equal(staff.status, 200);
  assert.equal((await staff.json()).data.total, 1);
});

test("03 my-lectures: restore возвращает текст версии и пишет новую версию restore; 422/404 на плохой ввод", async () => {
  const { app, state } = await compose();

  // версия 1 — исходное содержание (написана до появления журнала: сид)
  state.tables.content_versions.push({
    id: crypto.randomUUID(), table_name: "site_content:lectures", row_key: { id: LECTURE_OWN }, version_no: 1,
    data: { title: "Исходная лекция", body_md: "исходный текст", subject_slug: "histology" },
    source: "create", actor_user_id: OWNER, created_at: "2026-12-19T10:00:00.000Z", note: null,
  });
  await call(app, `/api/v1/my-lectures/${LECTURE_OWN}`, { method: "PATCH", body: { title: "Версия 2", body_md: "другой текст" } });
  await call(app, `/api/v1/my-lectures/${LECTURE_OWN}`, { method: "PATCH", body: { title: "Версия 3" } });
  assert.deepEqual(versionsOf(state, "site_content:lectures", LECTURE_OWN).map((row) => row.version_no).sort(), [1, 2, 3]);

  const restored = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/versions/restore`, { method: "POST", body: { version_no: 1 } });
  assert.equal(restored.status, 200);
  const body = (await restored.json()).data;
  assert.equal(body.restored, true);
  assert.equal(body.version_no, 1);
  assert.equal(body.item.title, "Исходная лекция");
  assert.equal(body.item.body_md, "исходный текст");
  assert.equal(body.recorded_version, 4);

  const store = state.tables.site_content.find((row) => row.key === "lectures");
  const item = store.payload.items.find((entry) => entry.id === LECTURE_OWN);
  assert.equal(item.title, "Исходная лекция");
  assert.equal(item.body_md, "исходный текст");

  const rows = versionsOf(state, "site_content:lectures", LECTURE_OWN);
  const last = rows.find((row) => row.version_no === 4);
  assert.equal(last.source, "restore");
  assert.equal(last.note, "Восстановление версии 1");
  assert.equal(last.data.title, "Исходная лекция");

  const noVersion = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/versions/restore`, { method: "POST", body: {} });
  assert.equal(noVersion.status, 422);
  const badVersion = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/versions/restore`, { method: "POST", body: { version_no: 0 } });
  assert.equal(badVersion.status, 422);
  const unknown = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/versions/restore`, { method: "POST", body: { version_no: 99 } });
  assert.equal(unknown.status, 404);
  assert.equal((await unknown.json()).error.code, "VERSION_NOT_FOUND");
});

test("04 my-lectures: отказ журнала версий не ломает сохранение и правку", async () => {
  const { app, state } = await compose();
  state.error = { content_versions: true };

  const created = await call(app, "/api/v1/my-lectures", { method: "POST", body: { title: "Без журнала", subject_slug: "histology" } });
  assert.equal(created.status, 201);

  const patched = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}`, { method: "PATCH", body: { title: "Правка без журнала" } });
  assert.equal(patched.status, 200);
  const payload = await patched.json();
  assert.equal(payload.data.lecture.title, "Правка без журнала");
  assert.equal(payload.data.version_no, null);

  const history = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/versions`);
  assert.equal(history.status, 503);
  assert.equal((await history.json()).error.code, "VERSIONS_UNAVAILABLE");
});

test("05 my-lectures: без service client правка сохраняется, версия не пишется (журнал недоступен)", async () => {
  const { app, state } = await compose();
  state.service = false;

  // Правка идёт клиентом пользователя (как и раньше) — контент сохраняется,
  // а снимок в content_versions не пишется: RLS журнала не пускает не-service.
  const patched = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}`, { method: "PATCH", body: { title: "Без сервисного ключа" } });
  assert.equal(patched.status, 200);
  const body = await patched.json();
  assert.equal(body.data.lecture.title, "Без сервисного ключа");
  assert.equal(body.data.version_no, null);
  assert.equal(state.tables.content_versions.length, 0);
});

// ── /my-questions ───────────────────────────────────────────────────────────

test("06 my-questions: версии при создании/правке, история и откат", async () => {
  const { app, state } = await compose();

  const created = await call(app, "/api/v1/my-questions", {
    method: "POST",
    body: { text: "Кто вырабатывает инсулин?", kind: "single", options: ["α-клетки", "β-клетки"], answer: "β-клетки", explanation: "островки" },
  });
  assert.equal(created.status, 201);
  const question = (await created.json()).data.question;
  assert.ok(question.id.startsWith("uq-"));

  let rows = versionsOf(state, "site_content:user_questions", question.id);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].source, "create");
  assert.equal(rows[0].data.text, "Кто вырабатывает инсулин?");

  const patched = await call(app, `/api/v1/my-questions/${question.id}`, { method: "PATCH", body: { text: "Какая клетка вырабатывает инсулин?" } });
  assert.equal(patched.status, 200);
  assert.equal((await patched.json()).data.version_no, 2);
  rows = versionsOf(state, "site_content:user_questions", question.id);
  assert.equal(rows[1].version_no, 2);
  assert.equal(rows[1].data.text, "Какая клетка вырабатывает инсулин?");

  const history = await call(app, `/api/v1/my-questions/${question.id}/versions`);
  assert.equal(history.status, 200);
  const data = (await history.json()).data;
  assert.equal(data.total, 2);
  assert.equal(data.current_version, 2);
  assert.equal(data.items[0].title, "Какая клетка вырабатывает инсулин?");

  const foreign = await call(app, `/api/v1/my-questions/${question.id}/versions`, { token: TOKEN_OTHER });
  assert.equal(foreign.status, 403);

  const restored = await call(app, `/api/v1/my-questions/${question.id}/versions/restore`, { method: "POST", body: { version_no: 1 } });
  assert.equal(restored.status, 200);
  const restoredBody = (await restored.json()).data;
  assert.equal(restoredBody.item.text, "Кто вырабатывает инсулин?");
  assert.equal(restoredBody.recorded_version, 3);

  const store = state.tables.site_content.find((row) => row.key === "user_questions");
  assert.equal(store.payload.items.find((entry) => entry.id === question.id).text, "Кто вырабатывает инсулин?");
  assert.equal(versionsOf(state, "site_content:user_questions", question.id).find((row) => row.version_no === 3).source, "restore");
});

// ── /my-lectures, /my-questions, /card-packs: reports без миграции ──────────

test("07 без миграции content_reports: POST/GET reports отвечают 503 REPORTS_UNAVAILABLE на всех трёх роутерах", async () => {
  const { app, state } = await compose();
  const questionCreated = await call(app, "/api/v1/my-questions", {
    method: "POST",
    body: { text: "Вопрос для жалобы", kind: "single", options: ["A", "B"], answer: "A" },
  });
  assert.equal(questionCreated.status, 201);
  const questionId = (await questionCreated.json()).data.question.id;
  state.missing = { content_reports: true };

  for (const [path, message] of [
    [`/api/v1/my-lectures/${LECTURE_OWN}/reports`, "ошибка в формуле"],
    [`/api/v1/my-questions/${questionId}/reports`, "ошибка в вопросе"],
    [`/api/v1/card-packs/${PACK_OWN_DRAFT}/reports`, "битая карточка"],
  ]) {
    const response = await call(app, path, { method: "POST", body: { message } });
    const body = await response.json();
    assert.equal(response.status, 503, `${path}: ${JSON.stringify(body)}`);
    assert.equal(body.error.code, "REPORTS_UNAVAILABLE");
    assert.match(body.error.message, /content_reports/);
  }

  for (const path of ["/api/v1/my-lectures/reports", "/api/v1/my-questions/reports", "/api/v1/card-packs/reports"]) {
    const response = await call(app, path);
    assert.equal(response.status, 503, path);
    assert.equal((await response.json()).error.code, "REPORTS_UNAVAILABLE");
  }

  // Версии при этом работают: журнал content_versions в проде есть.
  state.tables.content_versions.push({
    id: crypto.randomUUID(), table_name: "site_content:lectures", row_key: { id: LECTURE_OWN }, version_no: 1,
    data: { title: "Старая лекция" }, source: "create", actor_user_id: OWNER, created_at: "2026-12-20T10:00:00.000Z", note: null,
  });
  const history = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/versions`);
  assert.equal(history.status, 200);
});

// ── reports: валидация, создание, дубль, выдача ─────────────────────────────

test("08 my-lectures reports: валидация 422, создание 201, дубль 409, GET /reports — свои / staff — все", async () => {
  const { app, state } = await compose();

  const empty = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/reports`, { method: "POST", body: { message: "  " } });
  assert.equal(empty.status, 422);
  assert.equal((await empty.json()).error.code, "VALIDATION_ERROR");

  const badKind = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/reports`, { method: "POST", body: { kind: "spam", message: "что-то не так" } });
  assert.equal(badKind.status, 422);

  const tooLong = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/reports`, { method: "POST", body: { message: "я".repeat(2001) } });
  assert.equal(tooLong.status, 422);

  const created = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/reports`, { method: "POST", body: { kind: "error", message: "В формуле опечатка" } });
  assert.equal(created.status, 201);
  const report = (await created.json()).data.report;
  assert.equal(report.entity, "lecture");
  assert.equal(report.entity_id, LECTURE_OWN);
  assert.equal(report.reporter_id, OWNER);
  assert.equal(report.kind, "error");
  assert.equal(report.status, "open");
  assert.equal(state.tables.content_reports.length, 1);

  const duplicate = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/reports`, { method: "POST", body: { message: "ещё раз" } });
  assert.equal(duplicate.status, 409);
  assert.equal((await duplicate.json()).error.code, "ALREADY_REPORTED");

  const mine = await call(app, "/api/v1/my-lectures/reports");
  assert.equal(mine.status, 200);
  const mineData = (await mine.json()).data;
  assert.equal(mineData.scope, "mine");
  assert.equal(mineData.total, 1);
  assert.equal(mineData.items[0].id, report.id);

  const other = await call(app, "/api/v1/my-lectures/reports", { token: TOKEN_OTHER });
  assert.equal((await other.json()).data.total, 0, "чужая жалоба автору-студенту не видна");

  const staff = await call(app, "/api/v1/my-lectures/reports", { token: TOKEN_MODERATOR });
  const staffData = (await staff.json()).data;
  assert.equal(staffData.scope, "staff");
  assert.equal(staffData.total, 1);

  const filtered = await call(app, "/api/v1/my-lectures/reports?status=resolved", { token: TOKEN_MODERATOR });
  assert.equal((await filtered.json()).data.total, 0);
  const badStatus = await call(app, "/api/v1/my-lectures/reports?status=weird", { token: TOKEN_MODERATOR });
  assert.equal(badStatus.status, 422);
});

test("09 my-lectures/my-questions reports: о чужом занятии/вопросе — 403, неизвестный id — 404", async () => {
  const { app, state } = await compose();

  const foreign = await call(app, `/api/v1/my-lectures/${LECTURE_FOREIGN}/reports`, { method: "POST", body: { message: "ошибка в чужой лекции" } });
  assert.equal(foreign.status, 403);
  assert.equal(state.tables.content_reports.length, 0);

  const missing = await call(app, "/api/v1/my-lectures/lec-nope/reports", { method: "POST", body: { message: "ошибка" } });
  assert.equal(missing.status, 404);

  const questionMissing = await call(app, "/api/v1/my-questions/uq-nope/reports", { method: "POST", body: { message: "ошибка" } });
  assert.equal(questionMissing.status, 404);

  const anon = await call(app, `/api/v1/my-lectures/${LECTURE_OWN}/reports`, { method: "POST", token: null, body: { message: "ошибка" } });
  assert.equal(anon.status, 401);
});

// ── /card-packs ─────────────────────────────────────────────────────────────

test("10 card-packs: создание и правка пишут версии; GET /reports не перехватывается GET /:id", async () => {
  const { app, state } = await compose();

  const created = await call(app, "/api/v1/card-packs", {
    method: "POST",
    body: { title: "Новый пак", description: "к кардиологии", items: [{ front: "Q1", back: "A1" }, { front: "Q2", back: "A2" }] },
  });
  assert.equal(created.status, 201);
  const pack = (await created.json()).data.pack;

  let rows = versionsOf(state, "card_packs", pack.id);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].version_no, 1);
  assert.equal(rows[0].source, "create");
  assert.equal(rows[0].data.title, "Новый пак");
  assert.equal(rows[0].data.items.length, 2);
  assert.deepEqual(rows[0].data.items[0], { front: "Q1", back: "A1", image_file_id: null });

  const patched = await call(app, `/api/v1/card-packs/${pack.id}`, { method: "PATCH", body: { title: "Новый пак (правка)" } });
  assert.equal(patched.status, 200);
  rows = versionsOf(state, "card_packs", pack.id);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].version_no, 2);
  assert.equal(rows[1].data.title, "Новый пак (правка)");
  assert.equal(rows[1].data.items.length, 2);

  const history = await call(app, `/api/v1/card-packs/${pack.id}/versions`);
  assert.equal(history.status, 200);
  const data = (await history.json()).data;
  assert.equal(data.total, 2);
  assert.equal(data.items[0].title, "Новый пак (правка)");
  assert.equal(data.items[0].detail, "2 карточек");

  // Статический /reports объявлен раньше /:id — иначе вернулся бы 422 «Некорректный ID пака».
  const reports = await call(app, "/api/v1/card-packs/reports");
  assert.equal(reports.status, 200);
  const reportsBody = (await reports.json()).data;
  assert.equal(reportsBody.scope, "mine");
  assert.equal(reportsBody.items.length, 0);

  // Старый GET /:id продолжает работать.
  const detail = await call(app, `/api/v1/card-packs/${pack.id}`);
  assert.equal(detail.status, 200);
  assert.equal((await detail.json()).data.pack.title, "Новый пак (правка)");
});

test("11 card-packs: restore возвращает метаданные и карточки версии", async () => {
  const { app, state } = await compose();
  state.tables.content_versions.push({
    id: crypto.randomUUID(), table_name: "card_packs", row_key: { id: PACK_OWN_DRAFT }, version_no: 1,
    data: { title: "Первая редакция", description: "старое описание", subject_slug: "histology", subject_id: null, items: [{ front: "Старый Q", back: "Старый A", image_file_id: null }] },
    source: "create", actor_user_id: OWNER, created_at: "2026-12-19T10:00:00.000Z", note: null,
  });

  await call(app, `/api/v1/card-packs/${PACK_OWN_DRAFT}`, { method: "PATCH", body: { title: "Вторая редакция" } });

  const restored = await call(app, `/api/v1/card-packs/${PACK_OWN_DRAFT}/versions/restore`, { method: "POST", body: { version_no: 1 } });
  assert.equal(restored.status, 200);
  const body = (await restored.json()).data;
  assert.equal(body.restored, true);
  assert.equal(body.item.title, "Первая редакция");
  assert.equal(body.item.description, "старое описание");
  assert.equal(body.item.card_count, 1);

  const pack = state.tables.card_packs.find((row) => row.id === PACK_OWN_DRAFT);
  assert.equal(pack.title, "Первая редакция");
  const items = state.tables.card_pack_items.filter((row) => row.pack_id === PACK_OWN_DRAFT);
  assert.equal(items.length, 1);
  assert.equal(items[0].front, "Старый Q");

  const rows = versionsOf(state, "card_packs", PACK_OWN_DRAFT);
  const restoreRow = rows.find((row) => row.source === "restore");
  assert.ok(restoreRow, "откат записан новой версией");
  assert.equal(restoreRow.data.title, "Первая редакция");
  assert.equal(restoreRow.data.items.length, 1);

  const foreign = await call(app, `/api/v1/card-packs/${PACK_OWN_DRAFT}/versions/restore`, { method: "POST", token: TOKEN_OTHER, body: { version_no: 1 } });
  assert.equal(foreign.status, 404, "чужой черновик не раскрывается");
});

test("12 card-packs reports: чужой опубликованный пак — можно, чужой черновик — 404; владелец видит жалобу на свой пак", async () => {
  const { app, state } = await compose();

  const onPublished = await call(app, `/api/v1/card-packs/${PACK_OTHER_PUBLISHED}/reports`, { method: "POST", token: TOKEN_OTHER, body: { kind: "error", message: "В карточке ошибка" } });
  assert.equal(onPublished.status, 201);

  const onDraft = await call(app, `/api/v1/card-packs/${PACK_OTHER_DRAFT}/reports`, { method: "POST", token: TOKEN_OWNER, body: { message: "чужой черновик" } });
  assert.equal(onDraft.status, 404);
  assert.equal(state.tables.content_reports.length, 1);

  // Владелец пака (OTHER) видит жалобу в своём списке.
  const ownerList = await call(app, "/api/v1/card-packs/reports", { token: TOKEN_OTHER });
  assert.equal(ownerList.status, 200);
  assert.equal((await ownerList.json()).data.total, 1);

  // Посторонний студент (OWNER) её не видит; staff — видит.
  const strangerList = await call(app, "/api/v1/card-packs/reports", { token: TOKEN_OWNER });
  assert.equal((await strangerList.json()).data.total, 0);
  const staffList = await call(app, "/api/v1/card-packs/reports", { token: TOKEN_MODERATOR });
  const staffData = (await staffList.json()).data;
  assert.equal(staffData.total, 1);
  assert.equal(staffData.scope, "staff");

  const anon = await call(app, "/api/v1/card-packs/reports", { token: null });
  assert.equal(anon.status, 401);
});

test("13 card-packs: чужая история версий — 404 для черновика и 403 для опубликованного", async () => {
  const { app, state } = await compose();
  state.tables.content_versions.push({
    id: crypto.randomUUID(), table_name: "card_packs", row_key: { id: PACK_OTHER_PUBLISHED }, version_no: 1,
    data: { title: "Чужой опубликованный", items: [] }, source: "create", actor_user_id: OTHER, created_at: "2026-12-20T10:00:00.000Z", note: null,
  });

  const draft = await call(app, `/api/v1/card-packs/${PACK_OTHER_DRAFT}/versions`, { token: TOKEN_OWNER });
  assert.equal(draft.status, 404);
  const published = await call(app, `/api/v1/card-packs/${PACK_OTHER_PUBLISHED}/versions`, { token: TOKEN_OWNER });
  assert.equal(published.status, 403);
  const staff = await call(app, `/api/v1/card-packs/${PACK_OTHER_PUBLISHED}/versions`, { token: TOKEN_MODERATOR });
  assert.equal(staff.status, 200);
  assert.equal((await staff.json()).data.total, 1);
});
