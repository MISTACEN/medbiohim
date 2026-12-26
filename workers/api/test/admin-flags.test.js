/**
 * M2a: поведенческие тесты /flags и /admin/flags (feature flags в БД).
 *
 * Поднимается настоящий роутер `src/routes/admin-flags.ts` вместе с настоящими
 * `middleware/auth.ts` (requireAuth) и `routes/admin/shared.ts` (gate,
 * STRICT_ADMINS). Подменён только край `lib/supabase.ts`: проверка
 * bearer-токена, пользовательский клиент (RLS) и служебный клиент — фейковые.
 *
 * Проверяем поведение, а не текст исходника:
 *  - без токена — 401 на всех трёх маршрутах;
 *  - GET /flags — 200 для любого вошедшего, список отсортирован по key;
 *  - GET /admin/flags — 403 для student и moderator, 200 для admin;
 *  - PATCH /admin/flags/:key — 403 для не-админа (запись не идёт),
 *    200 для admin: строка upsert-ится служебным клиентом, ответ — item;
 *  - плохой rollout_pct / enabled / пустой патч / плохой ключ — 422 без записи;
 *  - ошибка БД на чтении — 503 DB_UNAVAILABLE.
 *
 * Run: node --test test/admin-flags.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";

import { Hono } from "hono";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

const ADMIN = { id: "22222222-2222-4222-8222-222222222222", email: "admin@example.test" };
const MODERATOR = { id: "44444444-4444-4444-8444-444444444444", email: "moderator@example.test" };
const STUDENT = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.test" };
const ADMIN_TOKEN = "admin-token";
const MODERATOR_TOKEN = "moderator-token";
const STUDENT_TOKEN = "student-token";

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_FLAGS__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const user = state.tokens[token];
  if (!user) return null;
  return { user, accessToken: token };
}
export function createUserClient(_env, accessToken) {
  return globalThis.__MBH_FLAGS__.userDbFor(accessToken);
}
export function createServiceClient() {
  return globalThis.__MBH_FLAGS__.serviceDb();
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

/**
 * Мини-клиент Supabase. `kind` — кто спрашивает: пользователь (RLS, по токену)
 * или служебный клиент. Роли отдаются из user_roles как `roles(code)`.
 */
function makeDb({ tables, roles = [], kind, state, error = null }) {
  function from(table) {
    const query = { table, filters: [], limit: null, order: null, pending: null };
    const rows = () => (tables[table] ||= []);

    function execute() {
      state.queries.push({
        kind,
        table,
        filters: query.filters.map(([column, value]) => `${column}=${value}`),
        order: query.order,
        limit: query.limit,
      });
      if (table === "user_roles") {
        return { data: roles.map((code) => ({ roles: { code } })), error: null, count: null };
      }
      if (error) return { data: null, error: { message: error } };
      let out = rows().slice();
      for (const [column, value] of query.filters) {
        out = out.filter((row) => String(row?.[column]) === String(value));
      }
      if (query.order) {
        const { column, ascending } = query.order;
        out.sort((a, b) => {
          const left = String(a?.[column] ?? "");
          const right = String(b?.[column] ?? "");
          return left < right ? (ascending ? -1 : 1) : left > right ? (ascending ? 1 : -1) : 0;
        });
      }
      if (typeof query.limit === "number") out = out.slice(0, query.limit);
      return { data: out, error: null, count: out.length };
    }

    const api = {
      select() {
        return api;
      },
      eq(column, value) {
        query.filters.push([column, value]);
        return api;
      },
      order(column, options) {
        query.order = { column, ascending: options?.ascending !== false };
        return api;
      },
      limit(value) {
        query.limit = value;
        return api;
      },
      upsert(row, options) {
        state.writes.push({ kind, table, row: { ...row }, onConflict: options?.onConflict });
        if (!error && table === "app_flags") {
          const list = rows();
          const index = list.findIndex((item) => item.key === row.key);
          if (index >= 0) {
            list[index] = { ...list[index], ...row };
            query.pending = { ...list[index] };
          } else {
            // Дефолты колонок миграции: enabled=false, rollout_pct=100, description=null.
            const created = { enabled: false, rollout_pct: 100, description: null, ...row };
            list.push(created);
            query.pending = { ...created };
          }
        }
        return api;
      },
      single() {
        if (error) return Promise.resolve({ data: null, error: { message: error } });
        if (query.pending) return Promise.resolve({ data: query.pending, error: null });
        const result = execute();
        return Promise.resolve({ data: (result.data || [])[0] ?? null, error: result.error });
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

/** Свежее состояние на каждый тест. */
function setup({ flags, error = null } = {}) {
  const tables = {
    app_flags: (
      flags ?? [
        {
          key: "alpha.exam",
          enabled: true,
          rollout_pct: 50,
          description: "Экзаменационные флаги",
          updated_at: "2026-12-19T10:00:00.000Z",
        },
        {
          key: "zebra.beta",
          enabled: false,
          rollout_pct: 0,
          description: null,
          updated_at: "2026-12-19T00:00:00.000Z",
        },
      ]
    ).map((row) => ({ ...row })),
  };
  const rolesByToken = {
    [ADMIN_TOKEN]: ["admin"],
    [MODERATOR_TOKEN]: ["moderator"],
    [STUDENT_TOKEN]: ["student"],
  };
  const state = {
    tokens: { [ADMIN_TOKEN]: ADMIN, [MODERATOR_TOKEN]: MODERATOR, [STUDENT_TOKEN]: STUDENT },
    tables,
    error,
    queries: [],
    writes: [],
    userDbFor(accessToken) {
      return makeDb({ tables, roles: rolesByToken[accessToken] || [], kind: `user:${accessToken}`, state, error });
    },
    serviceDb() {
      return makeDb({ tables, roles: ["service_role"], kind: "service", state, error });
    },
  };
  globalThis.__MBH_FLAGS__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: flags } = await import("../src/routes/admin-flags.ts");
    const app = new Hono();
    // Как в index.ts: v1.route("/", flags).
    app.route("/", flags);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path, { method = "GET", token, body, headers: extra = {} } = {}) {
  const app = await compose();
  const headers = { ...extra };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await app.request(
    path,
    { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) },
    {},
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
  return { status: response.status, body: parsed, text };
}

test("без токена: 401 на GET /flags, GET /admin/flags и PATCH /admin/flags/:key", async () => {
  const state = setup();

  const list = await request("/flags");
  assert.equal(list.status, 401);
  assert.equal(list.body.ok, false);
  assert.equal(list.body.error.code, "UNAUTHORIZED");

  const adminList = await request("/admin/flags");
  assert.equal(adminList.status, 401);
  assert.equal(adminList.body.error.code, "UNAUTHORIZED");

  const patch = await request("/admin/flags/alpha.exam", {
    method: "PATCH",
    body: { enabled: false },
  });
  assert.equal(patch.status, 401);
  assert.equal(patch.body.error.code, "UNAUTHORIZED");
  assert.equal(state.writes.length, 0, "без токена в БД ничего не пишется");
});

test("GET /flags: 200 любому вошедшему, список отсортирован по key, чтение пользовательским клиентом", async () => {
  const state = setup();

  const student = await request("/flags", { token: STUDENT_TOKEN });
  assert.equal(student.status, 200);
  assert.equal(student.body.ok, true);
  assert.deepEqual(
    student.body.data.items.map((item) => item.key),
    ["alpha.exam", "zebra.beta"],
  );
  assert.equal(student.body.data.items[0].rollout_pct, 50);
  assert.equal(student.body.data.items[0].description, "Экзаменационные флаги");

  // Чтение идёт клиентом пользователя (RLS SELECT), а не служебным ключом.
  const reads = state.queries.filter((q) => q.table === "app_flags");
  assert.equal(reads.length, 1);
  assert.equal(reads[0].kind, `user:${STUDENT_TOKEN}`);
  assert.deepEqual(reads[0].order, { column: "key", ascending: true });
  assert.equal(state.writes.length, 0);
});

test("GET /admin/flags: 403 для student и moderator, 200 для admin", async () => {
  setup();

  const student = await request("/admin/flags", { token: STUDENT_TOKEN });
  assert.equal(student.status, 403);
  assert.equal(student.body.ok, false);
  assert.equal(student.body.error.code, "FORBIDDEN");

  // Маршрут строже MANAGERS: модератору полный список недоступен.
  const moderator = await request("/admin/flags", { token: MODERATOR_TOKEN });
  assert.equal(moderator.status, 403);
  assert.equal(moderator.body.error.code, "FORBIDDEN");

  const admin = await request("/admin/flags", { token: ADMIN_TOKEN });
  assert.equal(admin.status, 200);
  assert.equal(admin.body.ok, true);
  assert.deepEqual(
    admin.body.data.items.map((item) => item.key),
    ["alpha.exam", "zebra.beta"],
  );
});

test("PATCH /admin/flags/:key: 403 для student и moderator, запись в БД не идёт", async () => {
  const state = setup();

  const student = await request("/admin/flags/alpha.exam", {
    method: "PATCH",
    token: STUDENT_TOKEN,
    body: { enabled: false },
  });
  assert.equal(student.status, 403);
  assert.equal(student.body.ok, false);
  assert.equal(student.body.error.code, "FORBIDDEN");

  const moderator = await request("/admin/flags/alpha.exam", {
    method: "PATCH",
    token: MODERATOR_TOKEN,
    body: { enabled: false },
  });
  assert.equal(moderator.status, 403);
  assert.equal(moderator.body.error.code, "FORBIDDEN");

  assert.equal(state.writes.length, 0, "не-админ не записал флаг");
  assert.equal(state.tables.app_flags[0].enabled, true, "строка флага не изменилась");
});

test("PATCH /admin/flags/:key админом: 200, строка обновлена служебным клиентом, ответ — item", async () => {
  const state = setup();

  const res = await request("/admin/flags/alpha.exam", {
    method: "PATCH",
    token: ADMIN_TOKEN,
    body: { enabled: false, rollout_pct: 25, description: "  Новое описание  " },
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.data.item.key, "alpha.exam");
  assert.equal(res.body.data.item.enabled, false);
  assert.equal(res.body.data.item.rollout_pct, 25);
  assert.equal(res.body.data.item.description, "Новое описание");

  // Запись — ровно один upsert по ключу и только служебным клиентом (RLS не даёт писать authenticated).
  assert.equal(state.writes.length, 1);
  assert.equal(state.writes[0].kind, "service");
  assert.equal(state.writes[0].table, "app_flags");
  assert.equal(state.writes[0].onConflict, "key");
  assert.equal(state.writes[0].row.key, "alpha.exam");
  assert.equal(typeof state.writes[0].row.updated_at, "string");

  const stored = state.tables.app_flags.find((row) => row.key === "alpha.exam");
  assert.equal(stored.enabled, false);
  assert.equal(stored.rollout_pct, 25);
  assert.equal(stored.description, "Новое описание");
  assert.notEqual(stored.updated_at, "2026-12-19T10:00:00.000Z", "updated_at обновлён");
});

test("PATCH /admin/flags/:key админом: частичный патч не трогает остальные поля, новый ключ создаётся", async () => {
  const state = setup();

  // Патч только enabled: rollout_pct и description остаются прежними.
  const partial = await request("/admin/flags/alpha.exam", {
    method: "PATCH",
    token: ADMIN_TOKEN,
    body: { enabled: false },
  });
  assert.equal(partial.status, 200);
  assert.equal(partial.body.data.item.enabled, false);
  assert.equal(partial.body.data.item.rollout_pct, 50);
  assert.equal(partial.body.data.item.description, "Экзаменационные флаги");

  // Новый ключ: создаётся с присланными полями.
  const created = await request("/admin/flags/new.flag", {
    method: "PATCH",
    token: ADMIN_TOKEN,
    body: { enabled: true, rollout_pct: 10, description: null },
  });
  assert.equal(created.status, 200);
  assert.equal(created.body.data.item.key, "new.flag");
  assert.equal(created.body.data.item.enabled, true);
  assert.equal(created.body.data.item.rollout_pct, 10);
  assert.equal(created.body.data.item.description, null);

  const stored = state.tables.app_flags.find((row) => row.key === "new.flag");
  assert.ok(stored, "новый флаг появился в таблице");
  assert.equal(stored.enabled, true);
  assert.equal(stored.rollout_pct, 10);
  assert.equal(state.writes.length, 2);
});

test("PATCH /admin/flags/:key: плохой rollout_pct/enabled, пустой патч, плохой ключ — 422 без записи", async () => {
  const state = setup();

  for (const rollout_pct of [101, -1, 12.5, "abc"]) {
    const res = await request("/admin/flags/alpha.exam", {
      method: "PATCH",
      token: ADMIN_TOKEN,
      body: { rollout_pct },
    });
    assert.equal(res.status, 422, `rollout_pct=${JSON.stringify(rollout_pct)} → 422`);
    assert.equal(res.body.ok, false);
    assert.equal(res.body.error.code, "VALIDATION_ERROR");
  }

  const empty = await request("/admin/flags/alpha.exam", {
    method: "PATCH",
    token: ADMIN_TOKEN,
    body: {},
  });
  assert.equal(empty.status, 422);
  assert.equal(empty.body.error.code, "VALIDATION_ERROR");

  const badEnabled = await request("/admin/flags/alpha.exam", {
    method: "PATCH",
    token: ADMIN_TOKEN,
    body: { enabled: "yes" },
  });
  assert.equal(badEnabled.status, 422);
  assert.equal(badEnabled.body.error.code, "VALIDATION_ERROR");

  const badKey = await request("/admin/flags/BadKey", {
    method: "PATCH",
    token: ADMIN_TOKEN,
    body: { enabled: true },
  });
  assert.equal(badKey.status, 422);
  assert.equal(badKey.body.error.code, "VALIDATION_ERROR");

  const longDescription = await request("/admin/flags/alpha.exam", {
    method: "PATCH",
    token: ADMIN_TOKEN,
    body: { description: "x".repeat(501) },
  });
  assert.equal(longDescription.status, 422);
  assert.equal(longDescription.body.error.code, "VALIDATION_ERROR");

  assert.equal(state.writes.length, 0, "ни один невалидный патч не дошёл до записи");
  assert.equal(state.tables.app_flags.length, 2);
});

test("422: rollout_pct: null и true — не целое число (исправлено по отчёту pack-61)", async () => {
  // Фактическое поведение маршрута: `hasRollout = input.rollout_pct !== undefined`,
  // затем `Number(input.rollout_pct)` — null → 0, true → 1, оба в диапазоне 0..100.
  // Сообщение об ошибке обещает «целое число от 0 до 100», т.е. ожидается 422.
  // Тест фиксирует пробел; при исправлении маршрута 200 здесь заменить на 422.
  setup();

  const nul = await request("/admin/flags/alpha.exam", {
    method: "PATCH",
    token: ADMIN_TOKEN,
    body: { rollout_pct: null },
  });
  assert.equal(nul.status, 422);
  assert.equal(nul.body.error.code, "VALIDATION_ERROR");

  const bool = await request("/admin/flags/alpha.exam", {
    method: "PATCH",
    token: ADMIN_TOKEN,
    body: { rollout_pct: true },
  });
  assert.equal(bool.status, 422);
  assert.equal(bool.body.error.code, "VALIDATION_ERROR");
});

test("ошибка БД на чтении: GET /flags отвечает 503 DB_UNAVAILABLE", async () => {
  setup({ error: "connection refused" });

  const res = await request("/flags", { token: STUDENT_TOKEN });
  assert.equal(res.status, 503);
  assert.equal(res.body.ok, false);
  assert.equal(res.body.error.code, "DB_UNAVAILABLE");
});

test("маршрут флагов зарегистрирован в index.ts (v1.route(\"/\", flags))", async () => {
  const index = await source("../src/index.ts");
  assert.match(index, /import flags from "\.\/routes\/admin-flags"/);
  assert.match(index, /v1\.route\("\/", flags\)/);
});

test("У-768: миграция app_flags — таблица, CHECK rollout_pct, RLS и только SELECT для authenticated", async () => {
  const migration = await source("../../../database/migrations/20261219190000_app_flags.sql");
  assert.match(migration, /create table if not exists public\.app_flags/);
  assert.match(migration, /key\s+text primary key/);
  assert.match(migration, /enabled\s+boolean not null default false/);
  assert.match(migration, /rollout_pct\s+int not null default 100 check \(rollout_pct between 0 and 100\)/);
  assert.match(migration, /description\s+text/);
  assert.match(migration, /updated_at\s+timestamptz not null default now\(\)/);
  assert.match(migration, /alter table public\.app_flags enable row level security/);
  assert.match(migration, /create policy app_flags_read on public\.app_flags\s+for select to authenticated using \(true\)/);
  assert.match(migration, /grant select on public\.app_flags to authenticated/);
  // Запись — только служебная роль (обходит RLS): пользовательских политик и прав нет.
  assert.doesNotMatch(migration, /grant (insert|update|delete|all)/i);
  assert.doesNotMatch(migration, /create policy[^;]*for (insert|update|delete|all)/i);
});

test("У-768: клиент flags.ts кэширует ответ на 60 с и использует fnv1a % 100", async () => {
  const flags = await source("../../../src/lib/flags.ts");
  assert.match(flags, /from "\.\/api"/);
  assert.match(flags, /FLAGS_CACHE_TTL_MS = 60_000/);
  assert.match(flags, /api<\{ items\?: AppFlag\[\] \}>\("\/flags"\)/);
  assert.match(flags, /fnv1a\(userId\)|fnv1a\(String\(userId/);
  assert.match(flags, /%\s*100/);
  assert.match(flags, /export async function isFlagEnabled\(key: string, userId\?: string \| null\)/);
});
