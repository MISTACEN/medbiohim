/**
 * QA55-CHEMISTRY-RECHECK: реальный GET /api/v1/subjects/chemistry.
 *
 * QA54-SUBJ-CHEMISTRY-404 добавил алиас chemistry → chemistry_organic_physical,
 * но прежний тест (subjects-chemistry-alias.test.mjs) проверял только исходник
 * регулярным выражением. Здесь поднимается настоящий Hono-роутер subjects.ts с
 * фейковой базой: запрос по короткому slug обязан вернуть строку
 * chemistry_organic_physical (200), неизвестный slug — 404, UUID — как раньше.
 *
 * Run: cd workers/api && node --test test/subjects-chemistry-route.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.test" };
const CHEM_ID = "67f64120-0000-4000-8000-000000000001";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_CHEM__;
  c.set("user", state.user);
  c.set("accessToken", "fake-access-token");
  c.set("supabase", state.db);
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_CHEM__.db; }
export function createUserClient() { return globalThis.__MBH_CHEM__.db; }
export async function verifyBearerUser() { return null; }
export function isConfigured() { return true; }
export const authFetch = (input, init) => fetch(input, init);
`;

const REDIS_STUB = `
export function getRedis() { return null; }
export async function rateLimit() { return { allowed: true, remaining: 10 }; }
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
    if (url.endsWith("/middleware/auth.ts")) return { format: "module", source: AUTH_STUB, shortCircuit: true };
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    if (url.endsWith("/lib/redis.ts")) return { format: "module", source: REDIS_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/** Мини-клиент Supabase: select/eq/in/limit и rpc поверх таблиц в памяти. */
function makeDb(state) {
  function from(table) {
    const query = { table, filters: [], inFilters: [], limit: null };
    const rows = () => (state.tables[table] || []).slice();
    const matched = () => {
      let out = rows();
      for (const [column, value] of query.filters) {
        out = out.filter((row) => row?.[column] === value);
      }
      for (const [column, values] of query.inFilters) {
        out = out.filter((row) => values.map(String).includes(String(row?.[column] ?? "")));
      }
      return query.limit == null ? out : out.slice(0, query.limit);
    };
    const api = {
      select() { return api; },
      eq(column, value) { query.filters.push([column, value]); return api; },
      in(column, values) { query.inFilters.push([column, values]); return api; },
      limit(value) { query.limit = Number(value); return api; },
      then(onFulfilled, onRejected) {
        return Promise.resolve({ data: matched(), error: null }).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return {
    from,
    rpc(name, params) {
      if (name === "medbiohim_subject_outline") {
        return Promise.resolve({ data: [{ total: 10, solved: 3 }], error: null });
      }
      return Promise.resolve({ data: null, error: { message: `unexpected rpc ${name}`, params } });
    },
  };
}

function setup(tables) {
  const state = { user: USER, tables, queries: [], db: null };
  state.db = makeDb(state);
  // Фиксируем .in("slug", ...) — тест видит, какие варианты слага реально ушли в БД.
  const baseFrom = state.db.from;
  state.db.from = (table) => {
    const query = baseFrom(table);
    const baseIn = query.in;
    query.in = (column, values) => {
      state.queries.push({ table, column, values: [...values] });
      return baseIn(column, values);
    };
    return query;
  };
  globalThis.__MBH_CHEM__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    appPromise = (async () => {
      const { default: subjects } = await import("../src/routes/subjects.ts");
      const app = new Hono();
      app.route("/api/v1/subjects", subjects);
      return app;
    })();
  }
  return appPromise;
}

async function request(path) {
  const app = await compose();
  const response = await app.request(`https://api.example.test${path}`, { method: "GET" }, {});
  return { status: response.status, body: await response.json() };
}

const chemistryRow = {
  id: CHEM_ID,
  name: "Органическая и физическая химия",
  slug: "chemistry_organic_physical",
  is_active: true,
  course_number: 2,
  semester: 3,
};

test("GET /api/v1/subjects/chemistry: алиас отдаёт реальную строку chemistry_organic_physical", async () => {
  const state = setup({ subjects: [chemistryRow] });
  const res = await request("/api/v1/subjects/chemistry");

  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.data.id, CHEM_ID);
  assert.equal(res.body.data.slug, "chemistry_organic_physical");
  assert.equal(res.body.data.name, "Органическая и физическая химия");
  assert.deepEqual(res.body.data.outline, { total: 10, solved: 3 });

  const slugQuery = state.queries.find((query) => query.table === "subjects" && query.column === "slug");
  assert.ok(slugQuery, "запрос по slug ушёл в БД");
  assert.ok(slugQuery.values.includes("chemistry"), "вариант chemistry в фильтре");
  assert.ok(slugQuery.values.includes("chemistry_organic_physical"), "вариант chemistry_organic_physical в фильтре");
});

test("GET /api/v1/subjects/organic_chemistry: старый длинный алиас тоже работает", async () => {
  setup({ subjects: [chemistryRow] });
  const res = await request("/api/v1/subjects/organic_chemistry");
  assert.equal(res.status, 200);
  assert.equal(res.body.data.id, CHEM_ID);
});

test("GET /api/v1/subjects/chemistry: неактивная строка не отдаётся", async () => {
  setup({ subjects: [{ ...chemistryRow, is_active: false }] });
  const res = await request("/api/v1/subjects/chemistry");
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, "NOT_FOUND");
});

test("GET /api/v1/subjects/unknown-slug: без алиаса — честный 404 NOT_FOUND", async () => {
  setup({ subjects: [chemistryRow] });
  const res = await request("/api/v1/subjects/totally_unknown_subject");
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, "NOT_FOUND");
});

test("GET /api/v1/subjects/<uuid>: поиск по id не затронут алиасом", async () => {
  const state = setup({ subjects: [chemistryRow] });
  const res = await request(`/api/v1/subjects/${CHEM_ID}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.id, CHEM_ID);
  assert.equal(state.queries.some((query) => query.column === "slug"), false);
});
