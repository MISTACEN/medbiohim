/**
 * MIGRATE-6b: поведенческие тесты админских манифестов в API.
 *
 * Поднимается настоящий роутер `src/routes/admin-content-extras.ts` вместе с
 * настоящими `middleware/auth.ts` (requireAuth) и `routes/admin/shared.ts`
 * (gate, STRICT_ADMINS). Подменён только край `lib/supabase.ts`: проверка
 * bearer-токена, пользовательский клиент (RLS) и служебный клиент — фейковые.
 *
 * Манифесты теперь лежат в `content_collections` (`manifest:em-captions` /
 * `manifest:bonus-manifest`, kind='manifest', is_published=true), и каждый —
 * одним элементом-документом в `content_collection_items` (order_index=0).
 *
 * Проверяем поведение, а не текст исходника:
 *  - без токена — 401 на обоих маршрутах (requireAuth);
 *  - student и teacher — 403 FORBIDDEN, в БД за payload никто не идёт;
 *  - admin — 200, отдаётся payload из content_collection_items по ключу
 *    коллекции manifest:*; data.key = manifest:<slug>;
 *  - RLS-чтение пользовательским клиентом (не служебным ключом) — основной путь;
 *  - RLS-чтение отказало — служебный клиент отдаёт манифест (200);
 *  - нет коллекции — 404 NOT_FOUND с подсказкой про импортёр;
 *  - коллекция без элемента — 503 CONTENT_INVALID;
 *  - payload не объект / без обязательных массивов — 503 CONTENT_INVALID;
 *  - ошибка БД — 503 DB_UNAVAILABLE.
 *
 * Run: node --test test/admin-content-extras.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const ADMIN = { id: "22222222-2222-4222-8222-222222222222", email: "admin@example.test" };
const TEACHER = { id: "33333333-3333-4333-8333-333333333333", email: "teacher@example.test" };
const STUDENT = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.test" };
const ADMIN_TOKEN = "admin-token";
const TEACHER_TOKEN = "teacher-token";
const STUDENT_TOKEN = "student-token";

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_EXTRAS__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const user = state.tokens[token];
  if (!user) return null;
  return { user, accessToken: token };
}
export function createUserClient(_env, accessToken) {
  return globalThis.__MBH_EXTRAS__.userDbFor(accessToken);
}
export function createServiceClient() {
  return globalThis.__MBH_EXTRAS__.serviceDb();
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

/** Таблицы манифестов: на них можно повесить ошибку только для пользовательского клиента. */
const MANIFEST_TABLES = ["content_collections", "content_collection_items"];

/**
 * Мини-клиент Supabase. `kind` — кто спрашивает: пользователь (RLS, по токену)
 * или служебный клиент. Роли отдаются из user_roles как `roles(code)`.
 * `error` — сообщение ошибки для таблиц из `errorTables` (null — для всех,
 * кроме user_roles); читает/сортирует как PostgREST: `.eq()`, `.order()`, `.limit()`.
 */
function makeDb({ tables, roles = [], kind, state, error = null, errorTables = null }) {
  const failFor = (table) => {
    if (!error || table === "user_roles") return null;
    if (errorTables && !errorTables.includes(table)) return null;
    return error;
  };

  function from(table) {
    const query = { table, filters: [], orders: [] };
    const rows = () => (tables[table] ||= []);

    function execute() {
      state.queries.push({
        kind,
        table,
        filters: query.filters.map(([column, value]) => `${column}=${value}`),
        orders: query.orders.map(([column, ascending]) => `${column}.${ascending ? "asc" : "desc"}`),
      });
      if (table === "user_roles") {
        return { data: roles.map((code) => ({ roles: { code } })), error: null };
      }
      const failure = failFor(table);
      if (failure) return { data: null, error: { message: failure } };
      let out = rows().slice();
      for (const [column, value] of query.filters) {
        out = out.filter((row) => String(row?.[column]) === String(value));
      }
      for (const [column, ascending] of query.orders.slice().reverse()) {
        out.sort((a, b) => {
          const left = a?.[column];
          const right = b?.[column];
          if (left === right) return 0;
          const cmp = left > right ? 1 : -1;
          return ascending ? cmp : -cmp;
        });
      }
      return { data: out, error: null };
    }

    const api = {
      select() {
        return api;
      },
      eq(column, value) {
        query.filters.push([column, value]);
        return api;
      },
      order(column, options = {}) {
        query.orders.push([column, options.ascending !== false]);
        return api;
      },
      limit() {
        return api;
      },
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

const EM_CAPTIONS = {
  source: "test-archive",
  files: [
    { file: "Апоптоз.docx", title: "Апоптоз", paragraphs: ["Апоптоз", "Кольцевидная конденсация хроматина"] },
  ],
  matching: [
    { file: "Апоптоз.docx", card_id: "feed-em-1", card_name: "Апоптоз", status: "confirmed" },
  ],
};

const BONUS_MANIFEST = {
  source: "test-bonus",
  generated: "2026-11-25",
  preparations: [
    {
      exam: "1.1",
      slug: "cytology-fat-inclusions",
      name: "Жировые включения",
      images: [{ role: "label", file: "cytology-fat-inclusions/label.jpg" }],
    },
  ],
  totals: { preparations: 1, files: 1, micro: 0 },
};

/**
 * Коллекции-манифесты в том виде, в каком их пишет
 * `tools/content/import_collections.mjs`: одна строка content_collections
 * (kind='manifest', is_published=true) + один элемент-документ.
 */
function defaultCollections() {
  return [
    {
      key: "manifest:em-captions",
      kind: "manifest",
      title: "em-captions",
      is_published: true,
      updated_at: "2026-12-20T09:00:00.000Z",
      items: [{ item_key: "item-1", order_index: 0, data: EM_CAPTIONS, updated_at: "2026-12-20T09:00:00.000Z" }],
    },
    {
      key: "manifest:bonus-manifest",
      kind: "manifest",
      title: "bonus-manifest",
      is_published: true,
      updated_at: "2026-12-20T08:30:00.000Z",
      items: [
        { item_key: "item-1", order_index: 0, data: BONUS_MANIFEST, updated_at: "2026-12-20T08:30:00.000Z" },
      ],
    },
  ];
}

/**
 * Свежее состояние на каждый тест.
 *  - `collections` — наборы для content_collections (+items); null — два манифеста по умолчанию;
 *  - `error` — ошибка БД для всех клиентов и таблиц (кроме user_roles);
 *  - `userError` — ошибка только у пользовательского клиента на таблицах манифестов
 *    (проверка fallback на служебный клиент).
 */
function setup({ collections = null, error = null, userError = null } = {}) {
  const list = collections ?? defaultCollections();
  const tables = { content_collections: [], content_collection_items: [] };
  for (const { items = [], ...collection } of list) {
    tables.content_collections.push(collection);
    for (const item of items) {
      tables.content_collection_items.push({ collection_key: collection.key, ...item });
    }
  }
  const rolesByToken = {
    [ADMIN_TOKEN]: ["admin"],
    [TEACHER_TOKEN]: ["teacher"],
    [STUDENT_TOKEN]: ["student"],
  };
  const state = {
    tokens: { [ADMIN_TOKEN]: ADMIN, [TEACHER_TOKEN]: TEACHER, [STUDENT_TOKEN]: STUDENT },
    tables,
    error,
    userError,
    queries: [],
    userDbFor(accessToken) {
      return makeDb({
        tables,
        roles: rolesByToken[accessToken] || [],
        kind: `user:${accessToken}`,
        state,
        error: userError ?? error,
        errorTables: userError ? MANIFEST_TABLES : null,
      });
    },
    serviceDb() {
      return makeDb({ tables, roles: ["service_role"], kind: "service", state, error });
    },
  };
  globalThis.__MBH_EXTRAS__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: extras } = await import("../src/routes/admin-content-extras.ts");
    const app = new Hono();
    // Как в index.ts: v1.route("/admin", adminContentExtras).
    app.route("/admin", extras);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path, { method = "GET", token } = {}) {
  const app = await compose();
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await app.request(path, { method, headers }, {});
  const text = await response.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { status: response.status, body: parsed, text };
}

const PATHS = ["/admin/content/em-captions", "/admin/content/bonus-manifest"];

test("без токена: 401 на обоих манифестах", async () => {
  setup();
  for (const path of PATHS) {
    const response = await request(path);
    assert.equal(response.status, 401, path);
    assert.equal(response.body.ok, false);
    assert.equal(response.body.error.code, "UNAUTHORIZED");
  }
});

test("student и teacher: 403 FORBIDDEN, манифест не читается", async () => {
  const state = setup();

  for (const path of PATHS) {
    for (const token of [STUDENT_TOKEN, TEACHER_TOKEN]) {
      const response = await request(path, { token });
      assert.equal(response.status, 403, `${path} ${token}`);
      assert.equal(response.body.ok, false);
      assert.equal(response.body.error.code, "FORBIDDEN");
    }
  }

  const reads = state.queries.filter((q) => MANIFEST_TABLES.includes(q.table));
  assert.equal(reads.length, 0, "не-админ не дошёл до чтения манифеста");
});

test("admin: 200 и payload из content_collections по ключу manifest:*", async () => {
  const state = setup();

  const em = await request("/admin/content/em-captions", { token: ADMIN_TOKEN });
  assert.equal(em.status, 200);
  assert.equal(em.body.ok, true);
  assert.equal(em.body.data.slug, "em-captions");
  assert.equal(em.body.data.key, "manifest:em-captions");
  assert.equal(em.body.data.updated_at, "2026-12-20T09:00:00.000Z");
  assert.equal(em.body.data.payload.matching.length, 1);
  assert.equal(em.body.data.payload.matching[0].card_id, "feed-em-1");
  assert.deepEqual(em.body.data.payload.files[0].paragraphs, [
    "Апоптоз",
    "Кольцевидная конденсация хроматина",
  ]);

  const bonus = await request("/admin/content/bonus-manifest", { token: ADMIN_TOKEN });
  assert.equal(bonus.status, 200);
  assert.equal(bonus.body.data.slug, "bonus-manifest");
  assert.equal(bonus.body.data.key, "manifest:bonus-manifest");
  assert.equal(bonus.body.data.updated_at, "2026-12-20T08:30:00.000Z");
  assert.equal(bonus.body.data.payload.preparations[0].slug, "cytology-fat-inclusions");
  assert.equal(bonus.body.data.payload.totals.files, 1);

  // site_content (static_content:*) больше не читается.
  assert.equal(state.queries.filter((q) => q.table === "site_content").length, 0);

  // Чтение идёт клиентом администратора (RLS), а не служебным ключом.
  const collections = state.queries.filter((q) => q.table === "content_collections");
  assert.equal(collections.length, 2);
  assert.equal(collections[0].kind, `user:${ADMIN_TOKEN}`);
  assert.deepEqual(collections[0].filters, ["key=manifest:em-captions", "is_published=true"]);
  assert.equal(collections[1].kind, `user:${ADMIN_TOKEN}`);
  assert.deepEqual(collections[1].filters, ["key=manifest:bonus-manifest", "is_published=true"]);

  const items = state.queries.filter((q) => q.table === "content_collection_items");
  assert.equal(items.length, 2);
  assert.equal(items[0].kind, `user:${ADMIN_TOKEN}`);
  assert.deepEqual(items[0].filters, ["collection_key=manifest:em-captions"]);
  assert.deepEqual(items[0].orders, ["order_index.asc", "item_key.asc"]);
  assert.equal(items[1].kind, `user:${ADMIN_TOKEN}`);
  assert.deepEqual(items[1].filters, ["collection_key=manifest:bonus-manifest"]);
});

test("RLS-чтение пользовательским клиентом отказало: служебный клиент отдаёт манифест", async () => {
  const state = setup({ userError: "permission denied for table content_collections" });

  const em = await request("/admin/content/em-captions", { token: ADMIN_TOKEN });
  assert.equal(em.status, 200);
  assert.equal(em.body.data.key, "manifest:em-captions");
  assert.equal(em.body.data.payload.matching[0].card_id, "feed-em-1");

  const collections = state.queries.filter((q) => q.table === "content_collections");
  assert.deepEqual(collections.map((q) => q.kind), [`user:${ADMIN_TOKEN}`, "service"]);
  const items = state.queries.filter((q) => q.table === "content_collection_items");
  assert.deepEqual(items.map((q) => q.kind), ["service"]);
});

test("нет коллекции в content_collections: 404 NOT_FOUND с подсказкой про импортёр", async () => {
  setup({ collections: [] });

  for (const path of PATHS) {
    const response = await request(path, { token: ADMIN_TOKEN });
    assert.equal(response.status, 404, path);
    assert.equal(response.body.ok, false);
    assert.equal(response.body.error.code, "NOT_FOUND");
    assert.match(response.body.error.message, /content_collections/);
    assert.match(response.body.error.message, /import_collections\.mjs/);
  }
});

test("коллекция без элемента-документа: 503 CONTENT_INVALID", async () => {
  setup({
    collections: [
      { key: "manifest:em-captions", kind: "manifest", is_published: true, updated_at: "2026-12-20T09:00:00.000Z", items: [] },
      { key: "manifest:bonus-manifest", kind: "manifest", is_published: true, updated_at: "2026-12-20T08:30:00.000Z", items: [] },
    ],
  });

  for (const path of PATHS) {
    const response = await request(path, { token: ADMIN_TOKEN });
    assert.equal(response.status, 503, path);
    assert.equal(response.body.ok, false);
    assert.equal(response.body.error.code, "CONTENT_INVALID");
    assert.match(response.body.error.message, /content_collection_items/);
  }
});

test("payload не объект или без обязательных массивов: 503 CONTENT_INVALID", async () => {
  setup({
    collections: [
      {
        key: "manifest:em-captions",
        kind: "manifest",
        is_published: true,
        updated_at: "2026-12-20T09:00:00.000Z",
        items: [{ item_key: "item-1", order_index: 0, data: ["не объект"], updated_at: "2026-12-20T09:00:00.000Z" }],
      },
      {
        key: "manifest:bonus-manifest",
        kind: "manifest",
        is_published: true,
        updated_at: "2026-12-20T09:00:00.000Z",
        items: [
          {
            item_key: "item-1",
            order_index: 0,
            data: { source: "test-bonus", preparations: "не массив" },
            updated_at: "2026-12-20T09:00:00.000Z",
          },
        ],
      },
    ],
  });

  const em = await request("/admin/content/em-captions", { token: ADMIN_TOKEN });
  assert.equal(em.status, 503);
  assert.equal(em.body.error.code, "CONTENT_INVALID");

  const bonus = await request("/admin/content/bonus-manifest", { token: ADMIN_TOKEN });
  assert.equal(bonus.status, 503);
  assert.equal(bonus.body.error.code, "CONTENT_INVALID");
  assert.match(bonus.body.error.message, /preparations/);
});

test("ошибка БД: 503 DB_UNAVAILABLE на обоих маршрутах", async () => {
  setup({ error: "relation content_collections does not exist" });

  for (const path of PATHS) {
    const response = await request(path, { token: ADMIN_TOKEN });
    assert.equal(response.status, 503, path);
    assert.equal(response.body.ok, false);
    assert.equal(response.body.error.code, "DB_UNAVAILABLE");
  }
});
