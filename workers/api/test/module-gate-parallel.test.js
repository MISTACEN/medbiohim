/**
 * moduleGate: независимые чтения доступа идут одним раундом, правила доступа
 * не меняются.
 *
 * Проверяется реальный moduleAccess из src/lib/module-access.ts с фейковой БД:
 *  1) реестр (app_modules), группы (group_memberships) и личные гранты
 *     (user_module_access) стартуют до ответа user_roles — это один раунд;
 *  2) групповые гранты (group_module_access) читаются только после списка
 *     групп и с его group_id;
 *  3) итог применения правил прежний: open открыт, restricted без выдачи
 *     закрыт, групповой allow открывает, личный deny запрещает.
 *
 * Run: cd workers/api && node --test test/module-gate-parallel.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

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
    if (url.endsWith("/lib/supabase.ts")) {
      return {
        format: "module",
        source:
          "export function createServiceClient() { return globalThis.__MBH_GATE_PAR__?.db ?? null; }\n" +
          "export function createUserClient() { return globalThis.__MBH_GATE_PAR__?.db ?? null; }\n" +
          "export const authFetch = (input, init) => fetch(input, init);\n" +
          "export function createAnonClient() { return globalThis.__MBH_GATE_PAR__?.db ?? null; }\n" +
          "export function isConfigured() { return true; }\n",
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

const { moduleGate } = await import("../src/lib/module-access.ts");

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

/**
 * Фейковая БД: таблицы в памяти, eq/in-фильтры, .then(). Для user_roles и
 * group_memberships можно подвесить ответ через deferred, чтобы проверить,
 * какие чтения стартуют, пока раунд ещё не завершён.
 */
function makeDb({
  roles = ["student"],
  appModules = [
    { key: "schedule", title: "Расписание", sort_order: 10, default_mode: "open", is_active: true },
    { key: "atlas", title: "Атлас", sort_order: 20, default_mode: "restricted", is_active: true },
  ],
  memberships = [{ group_id: "g-1", user_id: "u-1", is_active: true }],
  userGrants = [],
  groupGrants = [],
  hangRoles = false,
  hangMemberships = false,
} = {}) {
  const started = [];
  const queries = [];
  const rolesGate = hangRoles ? deferred() : null;
  const membershipsGate = hangMemberships ? deferred() : null;

  const tables = {
    user_roles: roles.map((code) => ({ roles: [{ code }] })),
    app_modules: appModules,
    group_memberships: memberships,
    user_module_access: userGrants.map((row, index) => ({ id: `u-${index + 1}`, ...row })),
    group_module_access: groupGrants.map((row, index) => ({ id: `g-${index + 1}`, ...row })),
  };

  function execute(query) {
    let rows = (tables[query.table] || []).slice();
    for (const [column, value] of query.eqs) rows = rows.filter((row) => row?.[column] === value);
    for (const [column, values] of query.ins) {
      rows = rows.filter((row) => values.map(String).includes(String(row?.[column] ?? "")));
    }
    return { data: rows, error: null };
  }

  function from(table) {
    const query = { table, eqs: [], ins: [], order: [], limit: null, range: null };
    started.push(table);
    queries.push(query);
    const api = {
      select() { return api; },
      eq(column, value) { query.eqs.push([column, value]); return api; },
      in(column, values) { query.ins.push([column, values]); return api; },
      order(column, options) { query.order.push([column, options]); return api; },
      range(fromRow, toRow) { query.range = [fromRow, toRow]; return api; },
      limit(value) { query.limit = value; return api; },
      then(onFulfilled, onRejected) {
        const run = async () => {
          if (table === "user_roles" && rolesGate) {
            await rolesGate.promise;
          }
          if (table === "group_memberships" && membershipsGate) {
            await membershipsGate.promise;
          }
          return execute(query);
        };
        return run().then(onFulfilled, onRejected);
      },
    };
    return api;
  }

  return { db: { from }, started, queries, rolesGate, membershipsGate };
}

function setup(options = {}) {
  const env = makeDb(options);
  globalThis.__MBH_GATE_PAR__ = env;
  return env;
}

function appFor(db, moduleKey) {
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.set("supabase", db);
    c.set("user", { id: "u-1" });
    await next();
  });
  app.get(`/gated-${moduleKey}`, moduleGate(moduleKey), (c) => c.json({ ok: true }));
  return app;
}

const tick = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

test("moduleGate: реестр, группы и личные гранты стартуют до ответа ролей (один раунд)", async () => {
  const env = setup({ hangRoles: true, hangMemberships: true });
  globalThis.__MBH_GATE_PAR__ = { db: env.db };
  const app = appFor(env.db, "atlas");
  const pending = app.request("/gated-atlas", undefined, {});

  await tick();
  // Роли и группы ещё не ответили, но независимые чтения уже начались.
  assert.deepEqual(
    env.started.slice().sort(),
    ["app_modules", "group_memberships", "user_module_access", "user_roles"].sort(),
  );
  assert.equal(env.started.includes("group_module_access"), false, "групповые гранты ждут список групп");

  // Роли пришли, но группы ещё нет: групповые гранты всё ещё не читаются.
  env.rolesGate.resolve();
  await tick();
  assert.equal(env.started.includes("group_module_access"), false, "групповые гранты зависят от групп");
  // Пока группы не ответили, доступ не вычислен — ответа ещё нет.
  let settled = false;
  void pending.then(() => { settled = true; });
  await tick();
  assert.equal(settled, false);

  env.membershipsGate.resolve();
  const res = await pending;
  assert.equal(res.status, 403, "atlas restricted: без выдачи закрыт");
  assert.equal(env.started.includes("group_module_access"), true);
  const groupQuery = env.queries.find((query) => query.table === "group_module_access");
  assert.deepEqual(groupQuery.ins, [["group_id", ["g-1"]]], "групповые гранты читаются по группам пользователя");
});

test("moduleGate: правила доступа прежние — open, restricted, групповой allow, личный deny", async () => {
  // open: schedule открыт без выдач.
  let env = setup();
  globalThis.__MBH_GATE_PAR__ = { db: env.db };
  assert.equal((await appFor(env.db, "schedule").request("/gated-schedule", undefined, {})).status, 200);

  // restricted: atlas закрыт без выдач.
  env = setup();
  globalThis.__MBH_GATE_PAR__ = { db: env.db };
  assert.equal((await appFor(env.db, "atlas").request("/gated-atlas", undefined, {})).status, 403);

  // restricted + групповой allow → открыт.
  env = setup({ groupGrants: [{ group_id: "g-1", module_key: "atlas", mode: "allow", expires_at: null }] });
  globalThis.__MBH_GATE_PAR__ = { db: env.db };
  assert.equal((await appFor(env.db, "atlas").request("/gated-atlas", undefined, {})).status, 200);

  // групповой allow + личный deny → закрыт (личный deny сильнее).
  env = setup({
    groupGrants: [{ group_id: "g-1", module_key: "atlas", mode: "allow", expires_at: null }],
    userGrants: [{ user_id: "u-1", module_key: "atlas", mode: "deny", expires_at: null }],
  });
  globalThis.__MBH_GATE_PAR__ = { db: env.db };
  assert.equal((await appFor(env.db, "atlas").request("/gated-atlas", undefined, {})).status, 403);
});
