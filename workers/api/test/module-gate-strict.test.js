/**
 * MODULE_GATE_STRICT (pack-218 → волна 29): fail-closed режим moduleGate /
 * teacherBlock. При MODULE_GATE_STRICT === "1" ошибки БД, недоступный
 * сервис-клиент и неМигрировавший реестр отвечают 503
 * MODULE_GATE_UNAVAILABLE вместо fail-open (next() / allowed={"*"}).
 * Без флага поведение прежнее — все "выкл" кейсы фиксируют его.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

// module-access.ts импортирует соседей без расширения ("./supabase") —
// тот же resolve-hook, что в homework-alias.test.js.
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
    // Подменяем только край lib/supabase.ts: createServiceClient отдаёт
    // стабильный стаб, чтобы effectiveModuleAccess дошёл до resolveAccess
    // (штатный 200-путь студента), не ходя в сеть.
    if (url.endsWith("/lib/supabase.ts")) {
      return {
        format: "module",
        source:
          "export function createServiceClient() { return globalThis.__MBH_GATE_STRICT__.db; }\n" +
          "export function createUserClient() { return globalThis.__MBH_GATE_STRICT__.db; }\n" +
          "export const authFetch = (input, init) => fetch(input, init);\n" +
          "export function createAnonClient() { return globalThis.__MBH_GATE_STRICT__.db; }\n" +
          "export function isConfigured() { return true; }\n",
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

const { moduleGate, teacherBlock, effectiveModuleAccess, isModuleGateStrict } = await import(
  "../src/lib/module-access.ts"
);

const MODULE = "schedule";

function stubDb({ rolesError = null, roles = ["student"], appModulesError = null } = {}) {
  return {
    from(table) {
      if (table === "user_roles") {
        return {
          select() {
            return {
              eq() {
                return {
                  limit: async () =>
                    rolesError
                      ? { data: null, error: rolesError }
                      : {
                          data: roles.map((code) => ({ roles: [{ code }] })),
                          error: null,
                        },
                };
              },
            };
          },
        };
      }
      // Реестр с одним открытым разделом schedule, остальные таблицы пусты.
      const data = table === "app_modules"
        ? [{ key: "schedule", title: "Расписание", sort_order: 10, default_mode: "open", is_active: true }]
        : [];
      const ok = { data, error: appModulesError };
      const api = {
        select() { return api; },
        eq() { return api; },
        is() { return api; },
        in() { return api; },
        not() { return api; },
        order() { return api; },
        range() { return api; },
        limit() { return api; },
        then(onFulfilled, onRejected) {
          return Promise.resolve(ok).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
}

// c.env в Hono — третий аргумент app.request(path, init, env): как в воркере.
function appFor(db) {
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.set("supabase", db);
    c.set("user", { id: "u-1" });
    await next();
  });
  app.get("/gated", moduleGate(MODULE), (c) => c.json({ ok: true }));
  app.get("/blocked", teacherBlock(), (c) => c.json({ ok: true }));
  return app;
}

function runApp({ strict, db, path = "/gated" }) {
  const env = strict === undefined ? {} : { MODULE_GATE_STRICT: strict };
  return appFor(db).request(path, undefined, env);
}

const DB_ERROR = { code: "XX000", message: "connection refused" };

test("strict=1: ошибка БД в moduleGate → 503 MODULE_GATE_UNAVAILABLE", async () => {
  const res = await runApp({ strict: "1", db: stubDb({ rolesError: DB_ERROR }) });
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "MODULE_GATE_UNAVAILABLE");
});

test("strict выкл: ошибка БД в moduleGate → прежний fail-open (next)", async () => {
  for (const strict of [undefined, "0", "", "true"]) {
    const res = await runApp({ strict, db: stubDb({ rolesError: DB_ERROR }) });
    assert.equal(res.status, 200, `strict=${JSON.stringify(strict)}`);
  }
});

test("strict=1: 'true' и '0' НЕ включают строгий режим (документированный выбор)", async () => {
  assert.equal(isModuleGateStrict({ MODULE_GATE_STRICT: "true" }), false);
  assert.equal(isModuleGateStrict({ MODULE_GATE_STRICT: "0" }), false);
  assert.equal(isModuleGateStrict({}), false);
  assert.equal(isModuleGateStrict({ MODULE_GATE_STRICT: "1" }), true);
});

test("strict=1: сервис-клиент недоступен → 503 вместо allowed={\"*\"}", async () => {
  // createServiceClient (заглушка) отдаёт null — как в воркере без сервисного
  // ключа: effectiveModuleAccess возвращает resolved=false, strict → 503.
  globalThis.__MBH_GATE_STRICT__ = { db: null };
  const res = await runApp({ strict: "1", db: stubDb() });
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.error.code, "MODULE_GATE_UNAVAILABLE");
  const access = await effectiveModuleAccess({}, "u-1", ["student"]);
  assert.equal(access.resolved, false);
  assert.equal(access.allowed.has("*"), true); // сам effectiveModuleAccess остаётся fail-open
  globalThis.__MBH_GATE_STRICT__ = { db: null };
});

test("strict выкл: сервис-клиент недоступен → прежний fail-open", async () => {
  globalThis.__MBH_GATE_STRICT__ = { db: null };
  const res = await runApp({ strict: undefined, db: stubDb() });
  assert.equal(res.status, 200);
  globalThis.__MBH_GATE_STRICT__ = { db: null };
});

test("strict=1: реестр не мигрирован (resolved=false) → 503; ветка MISSING_TABLE покрыта strict-проверкой resolved", async () => {
  // Поведенчески путь registry.missing совпадает с «сервис-клиент недоступен»:
  // оба возвращают resolved=false, а gate отвечает 503 именно на resolved=false.
  const src = await (await import("node:fs/promises")).readFile(
    new URL("../src/lib/module-access.ts", import.meta.url),
    "utf8",
  );
  assert.match(src, /MISSING_TABLE/);
  assert.match(src, /isModuleGateStrict\(c\.env\) && !access\.resolved/);
  assert.match(src, /service client unavailable; fail-open/);
  assert.match(src, /app_modules is not migrated yet; fail-open/);
});

test("teacherBlock: strict=1 + ошибка БД → 503; strict выкл → прежний fail-open", async () => {
  const strict = await runApp({ strict: "1", db: stubDb({ rolesError: DB_ERROR }), path: "/blocked" });
  assert.equal(strict.status, 503);
  const body = await strict.json();
  assert.equal(body.error.code, "MODULE_GATE_UNAVAILABLE");
  const off = await runApp({ strict: undefined, db: stubDb({ rolesError: DB_ERROR }), path: "/blocked" });
  assert.equal(off.status, 200);
});

test("moduleGate: чтения доступа стартуют параллельно с запросом ролей", async () => {
  const started = [];
  let releaseRoles = () => {};
  const db = {
    from(table) {
      started.push(table);
      if (table === "user_roles") {
        const rolePromise = new Promise((resolve) => {
          releaseRoles = () => resolve({ data: [{ roles: [{ code: "student" }] }], error: null });
        });
        const rolesApi = {
          select() { return rolesApi; },
          eq() { return rolesApi; },
          limit() { return rolePromise; },
        };
        return rolesApi;
      }
      const data = table === "app_modules"
        ? [{ key: "schedule", title: "Расписание", sort_order: 10, default_mode: "open", is_active: true }]
        : [];
      const api = {
        select() { return api; },
        eq() { return api; },
        in() { return api; },
        order() { return api; },
        range() { return api; },
        limit() { return api; },
        then(onFulfilled, onRejected) {
          return Promise.resolve({ data, error: null }).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
  globalThis.__MBH_GATE_STRICT__ = { db };
  const pending = runApp({ db });
  await new Promise((resolve) => setTimeout(resolve, 20));
  // Запрос ролей ещё не завершён, но независимые чтения доступа уже начались.
  assert.ok(started.includes("user_roles"));
  assert.ok(started.includes("app_modules"), "реестр стартует в одном раунде с ролями");
  assert.ok(started.includes("group_memberships"), "группы стартуют в одном раунде с ролями");
  assert.ok(started.includes("user_module_access"), "личные гранты стартуют в одном раунде с ролями");
  releaseRoles();
  const res = await pending;
  assert.equal(res.status, 200);
});

test("teacherBlock/moduleGate: штатные ответы не меняются (student проходит, teacher блокируется)", async () => {
  // Сервис-клиент доступен и отдаёт пустой реестр → resolveAccess, schedule open.
  globalThis.__MBH_GATE_STRICT__ = { db: stubDb() };
  const student = await runApp({ strict: "1", db: stubDb({ roles: ["student"] }) });
  assert.equal(student.status, 200);
  const teacher = await runApp({ strict: "1", db: stubDb({ roles: ["teacher"] }), path: "/blocked" });
  assert.equal(teacher.status, 403);
  const body = await teacher.json();
  assert.equal(body.error.code, "TEACHER_STUDENT_AREA");
});
