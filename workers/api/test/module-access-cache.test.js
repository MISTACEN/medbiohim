/**
 * W58-MODULEGATE-CACHE: прямой Upstash-кэш EffectiveAccess в moduleGate.
 *
 * Поднят настоящий module-access.ts; подменены края: `lib/supabase.ts`
 * (createServiceClient → фейковая БД) и `lib/redis.ts` (getRedis → память).
 * Проверяется:
 *  - попадание: второй запрос с теми же userId+ролями не читает таблицы доступа
 *    (реестр/группы/личные/групповые гранты), ответ тот же; запись с ex: 30;
 *  - промах: другие роли или другой пользователь — снова БД и свой ключ;
 *  - resolved:false (нет сервис-ключа / реестр не мигрирован) НЕ кэшируется;
 *  - ошибка Redis и отсутствие Redis — гейт работает как без кэша;
 *  - bump версии (module-access:ver) делает старые ключи недостижимыми;
 *  - мутации грантов/режима в routes/access.ts поднимают версию, а отклонённые
 *    запросы (422/503) — нет.
 *
 * Run: cd workers/api && node --test test/module-access-cache.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_ACCESS_CACHE__;
  c.set("user", state.user || { id: "admin-1", email: "admin@example.test" });
  c.set("supabase", state.db);
  c.set("accessToken", "fake-access-token");
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() {
  const state = globalThis.__MBH_ACCESS_CACHE__;
  return state.serviceDb === undefined ? state.db : state.serviceDb;
}
export function createUserClient() { return globalThis.__MBH_ACCESS_CACHE__.db; }
export function createAnonClient() { return globalThis.__MBH_ACCESS_CACHE__.db; }
export const authFetch = (input, init) => fetch(input, init);
export function isConfigured() { return true; }
`;

const REDIS_STUB = `
export function getRedis() { return globalThis.__MBH_ACCESS_CACHE__.redis; }
export async function rateLimit() { return { allowed: true, remaining: 10 }; }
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
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    if (url.endsWith("/lib/redis.ts")) return { format: "module", source: REDIS_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

const { moduleGate } = await import("../src/lib/module-access.ts");
const cache = await import("../src/lib/module-access-cache.ts");
const { default: accessRouter } = await import("../src/routes/access.ts");

const VERSION_KEY = "module-access:ver";
const GRANT_ID = "33333333-3333-4333-8333-333333333333";
const TARGET_ID = "11111111-1111-4111-8111-111111111111";

const MODULES = [
  { key: "schedule", title: "Расписание", sort_order: 10, default_mode: "open", is_active: true },
  { key: "atlas", title: "Атлас", sort_order: 20, default_mode: "restricted", is_active: true },
];

/** Стаб Upstash: get/set/incr в памяти + журнал вызовов и флаги ошибок. */
function makeRedis() {
  const store = new Map();
  const calls = { get: [], set: [], incr: [] };
  const redis = {
    store,
    calls,
    failGet: false,
    failSet: false,
    failIncr: false,
    async get(key) {
      calls.get.push(key);
      if (redis.failGet) throw new Error("redis get failed");
      return store.has(key) ? JSON.parse(store.get(key)) : null;
    },
    async set(key, value, options) {
      calls.set.push([key, value, options]);
      if (redis.failSet) throw new Error("redis set failed");
      store.set(key, JSON.stringify(value));
      return "OK";
    },
    async incr(key) {
      calls.incr.push(key);
      if (redis.failIncr) throw new Error("redis incr failed");
      const next = (Number(store.get(key)) || 0) + 1;
      store.set(key, JSON.stringify(next));
      return next;
    },
  };
  return redis;
}

/** Фейковая БД доступа: таблицы в памяти, eq/in/range-фильтры, счётчики чтений. */
function makeDb(state) {
  function from(table) {
    const query = { table, eqs: [], ins: [], order: [], limit: null, range: null };
    state.started.push(table);
    state.counts[table] = (state.counts[table] || 0) + 1;
    function execute() {
      if (state.errors?.[table]) return { data: null, error: state.errors[table] };
      let rows = (state.tables[table] || []).slice();
      for (const [column, value] of query.eqs) rows = rows.filter((row) => row?.[column] === value);
      for (const [column, values] of query.ins) {
        rows = rows.filter((row) => values.map(String).includes(String(row?.[column] ?? "")));
      }
      if (query.range) rows = rows.slice(query.range[0], query.range[1] + 1);
      return { data: rows, error: null };
    }
    const api = {
      select() { return api; },
      eq(column, value) { query.eqs.push([column, value]); return api; },
      in(column, values) { query.ins.push([column, values]); return api; },
      order(column, options) { query.order.push([column, options]); return api; },
      range(fromRow, toRow) { query.range = [fromRow, toRow]; return api; },
      limit(value) { query.limit = value; return api; },
      then(onFulfilled, onRejected) { return Promise.resolve(execute()).then(onFulfilled, onRejected); },
    };
    return api;
  }
  return { from };
}

/**
 * Фейковый сервис-клиент для routes/access.ts: select/insert/update/upsert/delete
 * с цепочкой eq → maybeSingle. Ошибки записи включаются флагом state.adminFail.
 */
function makeAdminDb(state) {
  function from(table) {
    const op = { table, action: "select", eqs: [], payload: null };
    state.adminOps.push(op);
    const api = {
      select() { return api; },
      eq(column, value) { op.eqs.push([column, value]); return api; },
      insert(payload) { op.action = "insert"; op.payload = payload; return api; },
      update(payload) { op.action = "update"; op.payload = payload; return api; },
      upsert(payload) { op.action = "upsert"; op.payload = payload; return api; },
      delete() { op.action = "delete"; return api; },
      order() { return api; },
      limit() { return api; },
      maybeSingle() {
        if (op.action === "select") {
          if (table === "app_modules") {
            const key = op.eqs[0]?.[1];
            return Promise.resolve({ data: key ? { key, title: "Атлас", default_mode: "open", is_active: true } : null, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        }
        if (state.adminFail) return Promise.resolve({ data: null, error: { message: "db down" } });
        const moduleKey = table === "app_modules" ? op.eqs[0]?.[1] : "atlas";
        return Promise.resolve({
          data: { id: GRANT_ID, key: moduleKey, module_key: moduleKey, mode: "allow", expires_at: null },
          error: null,
        });
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve({ data: null, error: null }).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return { from };
}

function setup({
  roles = ["student"],
  tables = null,
  errors = null,
  redis = makeRedis(),
  userId = "u-1",
} = {}) {
  const state = {
    redis,
    userId,
    tables: {
      user_roles: roles.map((code) => ({ user_id: userId, roles: [{ code }] })),
      app_modules: MODULES,
      group_memberships: [{ group_id: "g-1", user_id: "u-1", is_active: true }],
      user_module_access: [],
      group_module_access: [],
      ...(tables || {}),
    },
    errors,
    started: [],
    counts: {},
    adminOps: [],
    serviceDb: undefined,
    adminFail: false,
    user: { id: "admin-1", email: "admin@example.test" },
  };
  state.db = makeDb(state);
  state.reset = () => {
    state.started.length = 0;
  };
  globalThis.__MBH_ACCESS_CACHE__ = state;
  return state;
}

function appFor(moduleKey) {
  const app = new Hono();
  app.use("*", async (c, next) => {
    const state = globalThis.__MBH_ACCESS_CACHE__;
    c.set("supabase", state.db);
    c.set("user", { id: state.userId });
    await next();
  });
  app.get(`/gated-${moduleKey}`, moduleGate(moduleKey), (c) => c.json({ ok: true }));
  return app;
}

async function gate(moduleKey, options = {}) {
  const response = await appFor(moduleKey).request(
    options.path || `/gated-${moduleKey}`,
    undefined,
    options.env || {},
    options.executionCtx,
  );
  return { status: response.status, body: await response.json() };
}

const accessKeys = (state) => [...state.redis.store.keys()].filter((key) => key !== VERSION_KEY);

test("accessCacheKey: версия, пользователь и отсортированные уникальные роли", () => {
  assert.equal(
    cache.accessCacheKey(0, "u-1", ["student"]),
    "module-access:v0:u-1:student",
  );
  assert.equal(
    cache.accessCacheKey(7, "u-9", ["moderator", "student", "student"]),
    "module-access:v7:u-9:moderator,student",
    "порядок ролей не важен, дубли убираются",
  );
  assert.equal(cache.accessCacheKey(2, "u-1", ["Student", " "]), "module-access:v2:u-1:student");
});

test("parseCachedAccess: объект, строка JSON и битые значения", () => {
  const value = { allowed: ["schedule"], granted: [], denied: ["atlas"] };
  assert.deepEqual(cache.parseCachedAccess(value), value, "Upstash сам десериализует JSON");
  assert.deepEqual(cache.parseCachedAccess(JSON.stringify(value)), value, "строка JSON тоже читается");
  for (const broken of [null, undefined, "", "{не json", 42, [], {}, { allowed: ["a"] }, { allowed: "a", granted: [], denied: [] }]) {
    assert.equal(cache.parseCachedAccess(broken), null, `битое значение → null: ${JSON.stringify(broken)}`);
  }
});

test("версия: по умолчанию 0, bump поднимает, ошибки и отсутствие Redis — тихо", async () => {
  const state = setup();
  assert.equal(await cache.moduleAccessVersion({}), 0, "ключа нет → 0");
  await cache.bumpModuleAccessVersion({});
  assert.equal(await cache.moduleAccessVersion({}), 1);
  await cache.bumpModuleAccessVersion({});
  assert.equal(await cache.moduleAccessVersion({}), 2);
  assert.deepEqual(state.redis.calls.incr, [VERSION_KEY, VERSION_KEY]);

  state.redis.failIncr = true;
  state.redis.failGet = true;
  await cache.bumpModuleAccessVersion({});// не бросает
  assert.equal(await cache.moduleAccessVersion({}), 0, "ошибка Redis → 0");

  globalThis.__MBH_ACCESS_CACHE__ = { ...state, redis: null };
  await cache.bumpModuleAccessVersion({}); // не бросает
  assert.equal(await cache.moduleAccessVersion({}), 0, "нет Redis → 0");
  assert.equal(await cache.readAccessCache({}, "module-access:v0:u-1:student"), null);
  await cache.writeAccessCache({}, "module-access:v0:u-1:student", { allowed: [], granted: [], denied: [] });
});

test("writeAccessCache/readAccessCache: запись с ex: 30, чтение и ошибки", async () => {
  const state = setup();
  const key = "module-access:v0:u-1:student";
  const value = { allowed: ["schedule"], granted: [], denied: [] };
  await cache.writeAccessCache({}, key, value);
  assert.deepEqual(state.redis.calls.set[0], [key, value, { ex: 30 }], "жёсткий TTL 30 с");
  assert.deepEqual(await cache.readAccessCache({}, key), value);

  state.redis.failGet = true;
  state.redis.failSet = true;
  assert.equal(await cache.readAccessCache({}, key), null, "ошибка чтения → промах");
  await cache.writeAccessCache({}, "module-access:v0:u-1:moderator", value); // не бросает
  state.redis.failGet = false;
  state.redis.failSet = false;

  state.redis.store.set("module-access:v0:u-2:student", "{битый json");
  assert.equal(await cache.readAccessCache({}, "module-access:v0:u-2:student"), null);
});

test("moduleGate: промах → запись, попадание → только user_roles и тот же ответ", async () => {
  const state = setup({
    tables: { group_module_access: [{ group_id: "g-1", module_key: "atlas", mode: "allow", expires_at: null }] },
  });

  const first = await gate("atlas");
  assert.equal(first.status, 200, "групповой allow открывает atlas");
  assert.deepEqual(first.body, { ok: true });
  assert.deepEqual(
    state.started.slice().sort(),
    ["app_modules", "group_memberships", "group_module_access", "user_module_access", "user_roles"].sort(),
    "промах читает все таблицы доступа, как раньше",
  );
  assert.deepEqual(accessKeys(state), ["module-access:v0:u-1:student"], "ключ: версия 0, userId, роли");
  assert.deepEqual(
    JSON.parse(state.redis.store.get("module-access:v0:u-1:student")),
    { allowed: ["schedule", "atlas"], granted: ["atlas"], denied: [] },
    "кэшируется только resolved:true: allowed/granted/denied",
  );
  assert.deepEqual(state.redis.calls.set[0][2], { ex: 30 });

  state.reset();
  const second = await gate("atlas");
  assert.equal(second.status, 200);
  assert.deepEqual(second.body, first.body, "ответ из кэша тот же");
  assert.deepEqual(state.started, ["user_roles"], "попадание не читает таблицы доступа");
  assert.equal(state.redis.calls.set.length, 1, "повторной записи нет");
  assert.equal(state.redis.calls.get.includes("module-access:ver"), true, "версия читается всегда");
});

test("moduleGate: кэш закрытого раздела тоже работает (allowed без модуля → 403)", async () => {
  const state = setup();
  const first = await gate("atlas");
  assert.equal(first.status, 403);
  assert.equal(first.body.error.code, "MODULE_FORBIDDEN");
  assert.deepEqual(
    JSON.parse(state.redis.store.get("module-access:v0:u-1:student")),
    { allowed: ["schedule"], granted: [], denied: [] },
  );

  state.reset();
  const second = await gate("atlas");
  assert.equal(second.status, 403);
  assert.deepEqual(state.started, ["user_roles"], "закрытый раздел тоже отдаётся из кэша");
});

test("moduleGate: другой набор ролей или другой пользователь — промах и свой ключ", async () => {
  const state = setup({ tables: { group_module_access: [{ group_id: "g-1", module_key: "atlas", mode: "allow", expires_at: null }] } });
  await gate("atlas");
  assert.deepEqual(accessKeys(state), ["module-access:v0:u-1:student"]);

  // Другие роли: ключ другой, БД читается снова.
  state.tables.user_roles = [
    { user_id: "u-1", roles: [{ code: "moderator" }] },
    { user_id: "u-1", roles: [{ code: "student" }] },
  ];
  state.reset();
  assert.equal((await gate("atlas")).status, 200);
  assert.deepEqual(
    state.started.slice().sort(),
    ["app_modules", "group_memberships", "group_module_access", "user_module_access", "user_roles"].sort(),
    "другой набор ролей — промах",
  );
  assert.deepEqual(accessKeys(state).sort(), ["module-access:v0:u-1:moderator,student", "module-access:v0:u-1:student"]);

  // Другой пользователь — свой ключ, чужое решение не отдаётся.
  state.userId = "u-2";
  state.tables.user_roles = [{ user_id: "u-2", roles: [{ code: "student" }] }];
  state.tables.group_memberships = [{ group_id: "g-1", user_id: "u-2", is_active: true }];
  state.reset();
  assert.equal((await gate("atlas")).status, 200);
  assert.ok(state.started.includes("app_modules"), "другой userId — промах");
  assert.deepEqual(
    accessKeys(state).sort(),
    ["module-access:v0:u-1:moderator,student", "module-access:v0:u-1:student", "module-access:v0:u-2:student"],
  );

  state.reset();
  assert.equal((await gate("atlas")).status, 200);
  assert.deepEqual(state.started, ["user_roles"], "теперь u-2 в кэше");
});

test("moduleGate: resolved:false (нет сервис-ключа) не кэшируется", async () => {
  const state = setup();
  state.serviceDb = null; // createServiceClient → null: разделы не вычислить, fail-open

  for (let i = 0; i < 2; i += 1) {
    const res = await gate("atlas");
    assert.equal(res.status, 200, "fail-open без строгого режима");
  }
  assert.deepEqual(accessKeys(state), [], "resolved:false не попадает в кэш");
  assert.equal(state.redis.calls.set.length, 0);
  assert.deepEqual(state.started, ["user_roles", "user_roles"], "оба запроса прошли обычный путь");
});

test("moduleGate: resolved:false (реестр не мигрирован) не кэшируется; strict → 503 как раньше", async () => {
  const state = setup({ errors: { app_modules: { code: "42P01", message: "relation does not exist" } } });

  const first = await gate("schedule", { env: { MODULE_GATE_STRICT: "1" } });
  assert.equal(first.status, 503);
  assert.equal(first.body.error.code, "MODULE_GATE_UNAVAILABLE");
  assert.deepEqual(accessKeys(state), [], "MISSING_TABLE → resolved:false → без записи");

  state.reset();
  const second = await gate("schedule", { env: { MODULE_GATE_STRICT: "1" } });
  assert.equal(second.status, 503, "повторный запрос снова считает доступ по БД");
  assert.ok(state.started.includes("app_modules"), "кэш не подменил решение fail-open");
  assert.equal(state.counts.app_modules, 2);
  assert.deepEqual(accessKeys(state), []);
});

test("moduleGate: нет Redis — прежний путь без кэша", async () => {
  const state = setup({ redis: null });
  const res = await gate("schedule");
  assert.equal(res.status, 200);
  assert.ok(state.started.includes("app_modules"));
  assert.equal((await gate("atlas")).status, 403);
});

test("moduleGate: ошибка Redis (get/set) — гейт работает как без кэша", async () => {
  const state = setup({
    tables: { group_module_access: [{ group_id: "g-1", module_key: "atlas", mode: "allow", expires_at: null }] },
  });
  state.redis.failGet = true;
  state.redis.failSet = true;

  const opened = await gate("atlas");
  assert.equal(opened.status, 200, "решение из БД, ошибка Redis не ломает гейт");
  assert.ok(state.started.includes("group_module_access"));
  assert.deepEqual(accessKeys(state), [], "запись не удалась — ключей нет");

  state.reset();
  assert.equal((await gate("atlas")).status, 200, "повторный запрос снова читает БД");
  assert.ok(state.started.includes("app_modules"));

  // Закрытый раздел при ошибке Redis по-прежнему 403 (правила из БД).
  state.tables.group_module_access = [];
  assert.equal((await gate("atlas")).status, 403);
});

test("moduleGate: bump версии и отзыв гранта — старый ключ не читается", async () => {
  const state = setup({
    tables: { group_module_access: [{ group_id: "g-1", module_key: "atlas", mode: "allow", expires_at: null }] },
  });
  assert.equal((await gate("atlas")).status, 200);
  assert.deepEqual(accessKeys(state), ["module-access:v0:u-1:student"]);

  // Грант отозван и версия поднята (как после успешной мутации в access.ts).
  state.tables.group_module_access = [];
  await cache.bumpModuleAccessVersion({});
  assert.equal(await cache.moduleAccessVersion({}), 1);

  state.reset();
  const afterBump = await gate("atlas");
  assert.equal(afterBump.status, 403, "доступ пересчитан по БД: грант отозван");
  assert.ok(state.started.includes("group_module_access"), "ключ v1 — промах, несмотря на живой ключ v0");
  assert.deepEqual(accessKeys(state).sort(), ["module-access:v0:u-1:student", "module-access:v1:u-1:student"]);

  state.reset();
  assert.equal((await gate("atlas")).status, 403);
  assert.deepEqual(state.started, ["user_roles"], "новый ключ v1 уже в кэше");
});

test("moduleGate: запись в кэш уходит в waitUntil, когда ExecutionContext есть", async () => {
  const state = setup();
  const tasks = [];
  const executionCtx = { waitUntil(promise) { tasks.push(promise); }, passThroughOnException() {} };

  const res = await gate("schedule", { executionCtx });
  assert.equal(res.status, 200);
  assert.equal(tasks.length, 1, "запись поставлена в waitUntil");
  await Promise.all(tasks);
  assert.equal(state.redis.calls.set.length, 1);
  assert.deepEqual(accessKeys(state), ["module-access:v0:u-1:student"]);
});

test("routes/access.ts: выдача, отзыв гранта и смена режима поднимают версию", async () => {
  const state = setup();
  state.serviceDb = makeAdminDb(state);
  const app = new Hono();
  app.route("/api/v1/access", accessRouter);

  const post = await app.request("/api/v1/access/admin/grants", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ scope: "user", target_id: TARGET_ID, module_key: "atlas", mode: "allow" }),
  }, {}, undefined);
  assert.equal(post.status, 201);
  assert.deepEqual(state.redis.calls.incr, [VERSION_KEY], "успешная выдача → INCR версии");
  assert.equal(await cache.moduleAccessVersion({}), 1);

  const del = await app.request(`/api/v1/access/admin/grants/${GRANT_ID}?scope=user`, { method: "DELETE" }, {}, undefined);
  assert.equal(del.status, 200);
  assert.equal(state.redis.calls.incr.length, 2, "успешный отзыв → INCR версии");

  const patch = await app.request("/api/v1/access/admin/modules/atlas", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ default_mode: "restricted" }),
  }, {}, undefined);
  assert.equal(patch.status, 200);
  assert.equal(state.redis.calls.incr.length, 3, "смена режима раздела → INCR версии");
  assert.equal(await cache.moduleAccessVersion({}), 3);
});

test("routes/access.ts: отклонённые мутации версию не поднимают", async () => {
  const state = setup();
  state.serviceDb = makeAdminDb(state);
  const app = new Hono();
  app.route("/api/v1/access", accessRouter);

  const invalid = await app.request("/api/v1/access/admin/grants", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ scope: "user", target_id: "не-uuid", module_key: "atlas", mode: "allow" }),
  }, {}, undefined);
  assert.equal(invalid.status, 422);
  assert.deepEqual(state.redis.calls.incr, [], "валидация до записи — версия не тронута");

  state.adminFail = true;
  const failed = await app.request("/api/v1/access/admin/grants", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ scope: "user", target_id: TARGET_ID, module_key: "atlas", mode: "allow" }),
  }, {}, undefined);
  assert.equal(failed.status, 503);
  assert.deepEqual(state.redis.calls.incr, [], "неуспешная запись — версия не тронута");
});
