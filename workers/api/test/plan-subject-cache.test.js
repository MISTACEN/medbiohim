/**
 * wave58-J: серверный кэш GET /subject-plans/:slug и GET /subjects/:id.
 *
 * Подняты настоящие Hono-роутеры `src/routes/plans.ts` и `src/routes/subjects.ts`.
 * Подменены края: `middleware/auth.ts` (пользователь + фейковая БД) и
 * `lib/redis.ts` (getRedis → память). Проверяется:
 *  - /subject-plans/:slug: ключ per-user (другой userId → новый RPC), course и
 *    semester в ключе, повторный запрос не зовёт RPC, но отдаёт свежий requestId;
 *  - не-200 (403) не кэшируется; невалидный course/semester — 422 до RPC;
 *  - /subjects/:id: строки subjects из кэша (0 запросов БД), а outline-RPC
 *    (per-user) по-прежнему вызывается на каждый запрос; ошибка БД не кэшируется.
 *
 * Run: node --test test/plan-subject-cache.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_PLAN_CACHE__;
  c.set("user", state.user);
  c.set("accessToken", "fake-access-token");
  c.set("supabase", state.db);
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const REDIS_STUB = `
export function getRedis() { return globalThis.__MBH_PLAN_CACHE__.redis; }
export async function rateLimit() { return { allowed: true, remaining: 10 }; }
`;

// SEC-004: subjects.ts берёт outline только через createServiceClient.
const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_PLAN_CACHE__.serviceDb; }
export function createUserClient() { return globalThis.__MBH_PLAN_CACHE__.userDb; }
export async function verifyBearerUser() { return null; }
export function isConfigured() { return true; }
export const authFetch = (input, init) => fetch(input, init);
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
    if (url.endsWith("/middleware/auth.ts")) return { format: "module", source: AUTH_STUB, shortCircuit: true };
    if (url.endsWith("/lib/redis.ts")) return { format: "module", source: REDIS_STUB, shortCircuit: true };
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

const USER_A = { id: "11111111-1111-4111-8111-111111111111", email: "a@example.test" };
const USER_B = { id: "22222222-2222-4222-8222-222222222222", email: "b@example.test" };
const SUBJECT_ID = "b1000000-0000-4000-8000-000000000001";

function makeRedis() {
  const store = new Map();
  return {
    store,
    async get(key) {
      return store.has(key) ? JSON.parse(store.get(key)) : null;
    },
    async set(key, value) {
      store.set(key, JSON.stringify(value));
      return "OK";
    },
  };
}

/** Фейковая БД: цепочки select/eq/in/limit + rpc для плана и outline. */
function makeDb(state) {
  function from(table) {
    const query = { filters: [], inFilter: null, limit: null };
    function execute() {
      if (table === "subjects") state.subjectQueries += 1;
      if (state.errors?.[table]) return { data: null, error: { message: state.errors[table] } };
      let out = (state.tables[table] || []).slice();
      for (const [column, value] of query.filters) {
        out = out.filter((row) => String(row?.[column]) === String(value));
      }
      if (query.inFilter) {
        const [column, values] = query.inFilter;
        const allowed = new Set(values.map(String));
        out = out.filter((row) => allowed.has(String(row?.[column])));
      }
      if (typeof query.limit === "number") out = out.slice(0, query.limit);
      return { data: out, error: null };
    }
    const api = {
      select() { return api; },
      eq(column, value) { query.filters.push([column, value]); return api; },
      is() { return api; },
      order() { return api; },
      in(column, values) { query.inFilter = [column, values]; return api; },
      limit(value) { query.limit = value; return api; },
      maybeSingle() {
        const result = execute();
        return Promise.resolve({ data: (result.data || [])[0] ?? null, error: result.error });
      },
      then(resolve, reject) {
        return Promise.resolve(execute()).then(resolve, reject);
      },
    };
    return api;
  }
  return {
    from,
    async rpc(name, args) {
      if (name === "medbiohim_get_student_subject_plan") {
        state.planRpcCalls.push(args);
        if (state.planRpcForbidden) return { data: null, error: { code: "42501", message: "forbidden" } };
        return {
          data: {
            subject: {
              name: "Гистология",
              slug: "histology",
              course_number: args.p_course_number ?? 1,
              semester: args.p_semester ?? 2,
            },
            plan: { weeks: [{ n: 1, lecture: "Введение" }] },
          },
          error: null,
        };
      }
      if (name === "medbiohim_subject_outline") {
        state.outlineCalls.push(args);
        return { data: [{ total: 10, solved: 3 }], error: null };
      }
      throw new Error(`unexpected rpc ${name}`);
    },
  };
}

function setup({ tables = {}, errors = null, service = true } = {}) {
  const state = {
    user: USER_A,
    tables,
    errors,
    planRpcCalls: [],
    planRpcForbidden: false,
    outlineCalls: [],
    subjectQueries: 0,
    redis: makeRedis(),
    serviceDb: null,
    userDb: null,
  };
  state.db = makeDb(state);
  state.serviceDb = service ? state.db : null;
  state.userDb = state.db;
  globalThis.__MBH_PLAN_CACHE__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: plans } = await import("../src/routes/plans.ts");
    const { default: subjects } = await import("../src/routes/subjects.ts");
    const app = new Hono();
    app.route("/api/v1", plans);
    app.route("/api/v1/subjects", subjects);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function get(path) {
  const app = await compose();
  const response = await app.request(path, { method: "GET" }, {});
  return { status: response.status, body: await response.json() };
}

test("subject-plans/:slug: повторный GET тем же userId — из кэша (RPC один раз), requestId свежий", async () => {
  const state = setup();
  const path = "/api/v1/subject-plans/histology?course=1&semester=2";

  const first = await get(path);
  assert.equal(first.status, 200);
  assert.equal(first.body.ok, true);
  assert.equal(first.body.data.plan.subject, "Гистология");
  assert.equal(first.body.data.available, true);
  assert.equal(state.planRpcCalls.length, 1);
  assert.deepEqual(state.planRpcCalls[0], {
    p_subject_slug: "histology",
    p_course_number: 1,
    p_semester: 2,
  });
  assert.equal(state.redis.store.size, 1, "успешный 200 положен в кэш");
  const [key] = [...state.redis.store.keys()];
  assert.match(key, /^cache:v1:subject-plans:detail:[0-9a-f]{8}$/);

  const second = await get(path);
  assert.equal(second.status, 200);
  assert.equal(state.planRpcCalls.length, 1, "повторный запрос не зовёт RPC");
  assert.deepEqual(second.body.data, first.body.data, "данные из кэша те же");
  assert.match(second.body.requestId, /^[0-9a-f]{16}$/);
  assert.notEqual(second.body.requestId, first.body.requestId, "requestId — текущего запроса, не из кэша");
});

test("subject-plans/:slug: другой userId — свой ключ (RPC вызывается снова)", async () => {
  const state = setup();
  const path = "/api/v1/subject-plans/histology?course=1&semester=2";

  await get(path);
  assert.equal(state.planRpcCalls.length, 1);

  state.user = USER_B;
  const other = await get(path);
  assert.equal(other.status, 200);
  assert.equal(state.planRpcCalls.length, 2, "чужой кэш не отдаётся другому пользователю");

  state.user = USER_A;
  await get(path);
  assert.equal(state.planRpcCalls.length, 2, "кэш пользователя A на месте");
  assert.equal(state.redis.store.size, 2);
});

test("subject-plans/:slug: course и semester входят в ключ", async () => {
  const state = setup();
  await get("/api/v1/subject-plans/histology?course=1&semester=2");
  assert.equal(state.planRpcCalls.length, 1);

  await get("/api/v1/subject-plans/histology?course=2&semester=2");
  assert.equal(state.planRpcCalls.length, 2, "другой course — другой ключ");
  assert.equal(state.planRpcCalls[1].p_course_number, 2);

  await get("/api/v1/subject-plans/histology?course=1&semester=3");
  assert.equal(state.planRpcCalls.length, 3, "другой semester — другой ключ");
  assert.equal(state.planRpcCalls[2].p_semester, 3);

  await get("/api/v1/subject-plans/histology?course=1&semester=2");
  assert.equal(state.planRpcCalls.length, 3, "первый вариант уже в кэше");
});

test("subject-plans/:slug: 403 не кэшируется", async () => {
  const state = setup();
  state.planRpcForbidden = true;
  const path = "/api/v1/subject-plans/histology";

  const first = await get(path);
  assert.equal(first.status, 403);
  assert.equal(first.body.ok, false);
  assert.equal(first.body.error.code, "FORBIDDEN");
  assert.equal(state.redis.store.size, 0, "403 не записан в кэш");

  const second = await get(path);
  assert.equal(second.status, 403);
  assert.equal(state.planRpcCalls.length, 2, "повторный 403 снова идёт в RPC");
  assert.equal(state.redis.store.size, 0);

  // Доступ появился — 200 кэшируется как обычно.
  state.planRpcForbidden = false;
  const third = await get(path);
  assert.equal(third.status, 200);
  assert.equal(state.planRpcCalls.length, 3);
  const fourth = await get(path);
  assert.equal(fourth.status, 200);
  assert.equal(state.planRpcCalls.length, 3, "теперь 200 отдаётся из кэша");
});

test("subject-plans/:slug: невалидный course/semester — 422 до RPC и без записи в кэш", async () => {
  const state = setup();
  for (const query of ["course=abc", "course=9", "semester=17", "semester=0"]) {
    const res = await get(`/api/v1/subject-plans/histology?${query}`);
    assert.equal(res.status, 422, `ожидался 422 на ${query}`);
    assert.equal(res.body.ok, false);
    assert.equal(res.body.error.code, "VALIDATION_ERROR");
  }
  assert.equal(state.planRpcCalls.length, 0, "валидация до RPC");
  assert.equal(state.redis.store.size, 0, "ошибки не кэшируются");
});

test("subjects/:id: строки subjects из кэша, outline-RPC (per-user) не кэшируется", async () => {
  const state = setup({
    tables: {
      subjects: [{
        id: SUBJECT_ID,
        slug: "histology_cytology",
        name: "Гистология",
        course_number: 1,
        semester: 2,
        is_active: true,
        color_hex: "#fff",
      }],
    },
  });
  const path = "/api/v1/subjects/histology_cytology";

  const first = await get(path);
  assert.equal(first.status, 200);
  assert.equal(first.body.ok, true);
  assert.equal(first.body.data.slug, "histology_cytology");
  assert.deepEqual(first.body.data.outline, { total: 10, solved: 3 });
  assert.equal(state.subjectQueries, 1, "первый запрос читает subjects из БД");
  assert.equal(state.outlineCalls.length, 1);
  assert.equal(state.redis.store.size, 1, "строки subjects положены в кэш");
  const [key] = [...state.redis.store.keys()];
  assert.match(key, /^cache:v1:subjects:item:[0-9a-f]{8}$/);

  const second = await get(path);
  assert.equal(second.status, 200);
  assert.equal(state.subjectQueries, 1, "повторный запрос не читает subjects из БД");
  assert.equal(state.outlineCalls.length, 2, "outline per-user считается заново");
  assert.deepEqual(second.body.data.outline, { total: 10, solved: 3 });

  state.user = USER_B;
  const other = await get(path);
  assert.equal(other.status, 200);
  assert.equal(state.subjectQueries, 1, "строки subjects общие для всех авторизованных");
  assert.equal(state.outlineCalls.length, 3, "outline считается для каждого пользователя");
});

test("subjects/:id: без сервисного клиента outline = null (fail-closed, user-клиент не зовётся)", async () => {
  const state = setup({
    service: false,
    tables: {
      subjects: [{
        id: SUBJECT_ID,
        slug: "histology_cytology",
        name: "Гистология",
        course_number: 1,
        semester: 2,
        is_active: true,
      }],
    },
  });
  const res = await get("/api/v1/subjects/histology_cytology");
  assert.equal(res.status, 200);
  assert.equal(res.body.data.outline, null, "service null → outline не считается");
  assert.equal(state.outlineCalls.length, 0, "user-клиент не подменяет service для outline");
});

test("subjects/:id: ошибка БД не кэшируется", async () => {
  const state = setup({ errors: { subjects: "connection refused" } });
  const path = "/api/v1/subjects/histology_cytology";

  const first = await get(path);
  assert.equal(first.status, 503);
  assert.equal(first.body.error.code, "DB_UNAVAILABLE");
  const second = await get(path);
  assert.equal(second.status, 503);
  assert.equal(state.subjectQueries, 2, "503 не закэширован — повторный запрос снова в БД");
  assert.equal(state.redis.store.size, 0);
});
