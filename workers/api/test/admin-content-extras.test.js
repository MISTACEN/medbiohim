/**
 * MIGRATE-5: поведенческие тесты админских манифестов в API.
 *
 * Поднимается настоящий роутер `src/routes/admin-content-extras.ts` вместе с
 * настоящими `middleware/auth.ts` (requireAuth) и `routes/admin/shared.ts`
 * (gate, STRICT_ADMINS). Подменён только край `lib/supabase.ts`: проверка
 * bearer-токена, пользовательский клиент (RLS) и служебный клиент — фейковые.
 *
 * Проверяем поведение, а не текст исходника:
 *  - без токена — 401 на обоих маршрутах (requireAuth);
 *  - student и teacher — 403 FORBIDDEN, в БД за payload никто не идёт;
 *  - admin — 200, отдаётся payload из site_content по ключу static_content:*;
 *  - RLS-чтение пользовательским клиентом (не служебным ключом) — основной путь;
 *  - нет строки — 404 NOT_FOUND с подсказкой про зеркало;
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

/**
 * Мини-клиент Supabase. `kind` — кто спрашивает: пользователь (RLS, по токену)
 * или служебный клиент. Роли отдаются из user_roles как `roles(code)`.
 */
function makeDb({ tables, roles = [], kind, state, error = null }) {
  function from(table) {
    const query = { table, filters: [], pending: null };
    const rows = () => (tables[table] ||= []);

    function execute() {
      state.queries.push({
        kind,
        table,
        filters: query.filters.map(([column, value]) => `${column}=${value}`),
      });
      if (table === "user_roles") {
        return { data: roles.map((code) => ({ roles: { code } })), error: null };
      }
      if (error) return { data: null, error: { message: error } };
      let out = rows().slice();
      for (const [column, value] of query.filters) {
        out = out.filter((row) => String(row?.[column]) === String(value));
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
      limit() {
        return api;
      },
      maybeSingle() {
        if (error) return Promise.resolve({ data: null, error: { message: error } });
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

/** Свежее состояние на каждый тест. */
function setup({ content = null, error = null } = {}) {
  const tables = {
    site_content: Object.entries(
      content ?? {
        "static_content:em-captions": { payload: EM_CAPTIONS, updated_at: "2026-12-20T09:00:00.000Z" },
        "static_content:bonus-manifest": { payload: BONUS_MANIFEST, updated_at: "2026-12-20T08:30:00.000Z" },
      },
    ).map(([key, row]) => ({ key, ...row })),
  };
  const rolesByToken = {
    [ADMIN_TOKEN]: ["admin"],
    [TEACHER_TOKEN]: ["teacher"],
    [STUDENT_TOKEN]: ["student"],
  };
  const state = {
    tokens: { [ADMIN_TOKEN]: ADMIN, [TEACHER_TOKEN]: TEACHER, [STUDENT_TOKEN]: STUDENT },
    tables,
    error,
    queries: [],
    userDbFor(accessToken) {
      return makeDb({ tables, roles: rolesByToken[accessToken] || [], kind: `user:${accessToken}`, state, error });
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

test("student и teacher: 403 FORBIDDEN, payload из site_content не читается", async () => {
  const state = setup();

  for (const path of PATHS) {
    for (const token of [STUDENT_TOKEN, TEACHER_TOKEN]) {
      const response = await request(path, { token });
      assert.equal(response.status, 403, `${path} ${token}`);
      assert.equal(response.body.ok, false);
      assert.equal(response.body.error.code, "FORBIDDEN");
    }
  }

  const reads = state.queries.filter((q) => q.table === "site_content");
  assert.equal(reads.length, 0, "не-админ не дошёл до чтения манифеста");
});

test("admin: 200 и payload из site_content по ключу static_content:*", async () => {
  const state = setup();

  const em = await request("/admin/content/em-captions", { token: ADMIN_TOKEN });
  assert.equal(em.status, 200);
  assert.equal(em.body.ok, true);
  assert.equal(em.body.data.slug, "em-captions");
  assert.equal(em.body.data.key, "static_content:em-captions");
  assert.equal(em.body.data.updated_at, "2026-12-20T09:00:00.000Z");
  assert.equal(em.body.data.payload.matching.length, 1);
  assert.equal(em.body.data.payload.matching[0].card_id, "feed-em-1");
  assert.deepEqual(em.body.data.payload.files[0].paragraphs, [
    "Апоптоз",
    "Кольцевидная конденсация хроматина",
  ]);

  const bonus = await request("/admin/content/bonus-manifest", { token: ADMIN_TOKEN });
  assert.equal(bonus.status, 200);
  assert.equal(bonus.body.data.key, "static_content:bonus-manifest");
  assert.equal(bonus.body.data.payload.preparations[0].slug, "cytology-fat-inclusions");
  assert.equal(bonus.body.data.payload.totals.files, 1);

  // Чтение идёт клиентом администратора (RLS), а не служебным ключом.
  const reads = state.queries.filter((q) => q.table === "site_content");
  assert.equal(reads.length, 2);
  assert.equal(reads[0].kind, `user:${ADMIN_TOKEN}`);
  assert.deepEqual(reads[0].filters, ["key=static_content:em-captions"]);
  assert.equal(reads[1].kind, `user:${ADMIN_TOKEN}`);
  assert.deepEqual(reads[1].filters, ["key=static_content:bonus-manifest"]);
});

test("нет строки в site_content: 404 NOT_FOUND с подсказкой про зеркало", async () => {
  setup({ content: {} });

  for (const path of PATHS) {
    const response = await request(path, { token: ADMIN_TOKEN });
    assert.equal(response.status, 404, path);
    assert.equal(response.body.ok, false);
    assert.equal(response.body.error.code, "NOT_FOUND");
    assert.match(response.body.error.message, /mirror_static_content\.mjs/);
  }
});

test("payload не объект или без обязательных массивов: 503 CONTENT_INVALID", async () => {
  setup({
    content: {
      "static_content:em-captions": { payload: ["не объект"], updated_at: "2026-12-20T09:00:00.000Z" },
      "static_content:bonus-manifest": {
        payload: { source: "test-bonus", preparations: "не массив" },
        updated_at: "2026-12-20T09:00:00.000Z",
      },
    },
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
  setup({ error: "relation site_content does not exist" });

  for (const path of PATHS) {
    const response = await request(path, { token: ADMIN_TOKEN });
    assert.equal(response.status, 503, path);
    assert.equal(response.body.ok, false);
    assert.equal(response.body.error.code, "DB_UNAVAILABLE");
  }
});
