/**
 * У-464: guard деструктивных админ-действий.
 *
 * Матрица поведения:
 *  - production / staging / пустой APP_ENV (fail-closed) без ALLOW_DESTRUCTIVE_ADMIN=1
 *    → 403 DESTRUCTIVE_ADMIN_BLOCKED, обработчик не выполняется;
 *  - production + ALLOW_DESTRUCTIVE_ADMIN=1 → guard пропускает, работает прежняя логика;
 *  - development → guard пропускает.
 *
 * Проверяются все 12 эндпоинтов через настоящие Hono-приложения и настоящие
 * обработчики; подменён только край lib/supabase.ts (bearer-токен и фейковая БД).
 *
 * Run: node --test test/admin-destructive-guard.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { Hono } from "hono";

const ADMIN = { id: "22222222-2222-4222-8222-222222222222", email: "admin@example.test" };
const ADMIN_TOKEN = "admin-token";
const VERSION_ID = "11111111-1111-4111-8111-111111111111";
const ENTRY_ID = "33333333-3333-4333-8333-333333333333";

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_DESTRUCTIVE__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const user = state.tokens[token];
  if (!user) return null;
  return { user, accessToken: token };
}
export function createUserClient(_env, accessToken) {
  return globalThis.__MBH_DESTRUCTIVE__.dbFor(accessToken);
}
export function createServiceClient() {
  return null;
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
    // trainer-cards → trainers/shared тянет data/histology-drive-index.json:
    // bare Node не читает JSON без import attribute — отдаём тот же default-экспорт.
    if (url.endsWith(".json")) {
      const source = readFileSync(fileURLToPath(url), "utf8");
      return { format: "module", source: `export default ${source};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

function makeDb({ roles = [] } = {}) {
  function from(table) {
    const query = { table };
    function execute() {
      if (table === "user_roles") {
        return { data: roles.map((code) => ({ roles: { code } })), error: null };
      }
      return { data: [], error: null };
    }
    const api = {
      select() { return api; },
      eq() { return api; },
      neq() { return api; },
      in() { return api; },
      is() { return api; },
      order() { return api; },
      limit() { return api; },
      delete() { return api; },
      update() { return api; },
      insert() { return api; },
      upsert() { return api; },
      maybeSingle() {
        if (table === "user_roles") return Promise.resolve({ data: roles[0] ? { roles: { code: roles[0] } } : null, error: null });
        // Строки нет → обработчик честно отвечает 404 (значит guard и ролевой
        // gate пройдены, до записи дело не дошло).
        return Promise.resolve({ data: null, error: null });
      },
      single() { return api.maybeSingle(); },
      then(onFulfilled, onRejected) {
        return Promise.resolve(execute()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return { from };
}

function setup() {
  const state = {
    tokens: { [ADMIN_TOKEN]: ADMIN },
    dbFor() { return makeDb({ roles: ["admin"] }); },
  };
  globalThis.__MBH_DESTRUCTIVE__ = state;
  return state;
}

let modulesPromise = null;
async function modules() {
  if (!modulesPromise) {
    const [guard, attestations, account, parity, schedule, database, questions, lectures, announcements, trainerCards] = await Promise.all([
      import("../src/lib/admin-guards.ts"),
      import("../src/routes/admin-attestations.ts"),
      import("../src/routes/admin-account.ts"),
      import("../src/routes/admin-parity.ts"),
      import("../src/routes/admin-schedule.ts"),
      import("../src/routes/admin-database.ts"),
      import("../src/routes/admin/questions.ts"),
      import("../src/routes/admin/lectures.ts"),
      import("../src/routes/admin/announcements.ts"),
      import("../src/routes/admin/trainer-cards.ts"),
    ]);
    modulesPromise = Promise.resolve({ guard, attestations, account, parity, schedule, database, questions, lectures, announcements, trainerCards });
  }
  return modulesPromise;
}

async function request(app, path, { method = "GET", token, body, env = {} } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await app.request(
    path,
    { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) },
    env,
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
  return { status: response.status, body: parsed };
}

const PROD_BLOCKED = { APP_ENV: "production" };
const PROD_ALLOWED = { APP_ENV: "production", ALLOW_DESTRUCTIVE_ADMIN: "1" };
const DEV = { APP_ENV: "development" };

test("lib/admin-guards: матрица окружений (fail-closed для не-dev без флага)", async () => {
  const { guard } = await modules();
  const blocked = (env) => guard.isDestructiveAdminBlocked(env);

  assert.equal(blocked({}), true, "APP_ENV не задан — считаем продом");
  assert.equal(blocked({ APP_ENV: "" }), true);
  assert.equal(blocked({ APP_ENV: "production" }), true);
  assert.equal(blocked({ APP_ENV: " production " }), true, "пробелы/регистр не обходят guard");
  assert.equal(blocked({ APP_ENV: "production", ALLOW_DESTRUCTIVE_ADMIN: "0" }), true);
  assert.equal(blocked({ APP_ENV: "production", ALLOW_DESTRUCTIVE_ADMIN: "true" }), true, "разрешён только 1");
  assert.equal(blocked({ APP_ENV: "staging" }), true, "staging без флага тоже заблокирован");

  assert.equal(blocked({ APP_ENV: "production", ALLOW_DESTRUCTIVE_ADMIN: "1" }), false);
  assert.equal(blocked({ APP_ENV: "production", ALLOW_DESTRUCTIVE_ADMIN: " 1 " }), false);
  for (const appEnv of ["development", "dev", "local", "test", "DEVELOPMENT"]) {
    assert.equal(blocked({ APP_ENV: appEnv }), false, `${appEnv}: dev пропускает`);
  }
});

test("12 эндпоинтов: в prod без флага — 403 DESTRUCTIVE_ADMIN_BLOCKED; с флагом и в dev — прежняя логика", async () => {
  const { attestations, account, parity, schedule, database, questions, lectures, announcements, trainerCards } = await modules();
  setup();

  const app = new Hono();
  app.route("/", attestations.default);
  app.route("/", account.default);
  app.route("/", parity.default);
  app.route("/", schedule.default);
  app.route("/", database.default);
  const contentAdmin = new Hono();
  questions.registerQuestions(contentAdmin);
  lectures.registerLectures(contentAdmin);
  announcements.registerAnnouncements(contentAdmin);
  trainerCards.registerTrainerCards(contentAdmin);
  app.route("/", contentAdmin);

  const cases = [
    {
      name: "DELETE /admin/attestations/:subject/:slug",
      path: "/attestations/biology/demo",
      method: "DELETE",
      // Gate пройден, строки нет → прежний 404.
      passedStatus: 404,
      passedCode: "NOT_FOUND",
    },
    {
      name: "POST /admin/account-deletion/sweep",
      path: "/account-deletion/sweep",
      method: "POST",
      body: { dry_run: true },
      // requireAdminRole пройден, service_role не настроен → прежний 503.
      passedStatus: 503,
      passedCode: "SWEEP_NOT_CONFIGURED",
    },
    {
      name: "POST /admin/db/audit/:id/rollback",
      path: `/db/audit/${VERSION_ID}/rollback`,
      method: "POST",
      // Gate пройден, версии нет → прежний 404.
      passedStatus: 404,
      passedCode: "VERSION_NOT_FOUND",
    },
    {
      name: "POST /admin/schedule/rollback/:scheduleId/:targetVersion",
      path: `/schedule/rollback/${VERSION_ID}/1`,
      method: "POST",
      // isAdmin пройден → прежний честный 501.
      passedStatus: 501,
      passedCode: "ROLLBACK_NOT_IMPLEMENTED",
    },
    {
      name: "DELETE /admin/schedule/entries/:id",
      path: `/schedule/entries/${ENTRY_ID}`,
      method: "DELETE",
      // isAdmin пройден, записи нет → прежний 404.
      passedStatus: 404,
      passedCode: "NOT_FOUND",
    },
    {
      name: "POST /admin/database/:id/sql",
      path: "/supabase_primary/sql",
      method: "POST",
      body: { sql: "select 1", confirm: true },
      // requireAdmin пройден, service_role не настроен → прежний 503.
      passedStatus: 503,
      passedCode: "SERVICE_ROLE_REQUIRED",
    },
    {
      name: "DELETE /admin/database/:id/rows/:table",
      path: `/supabase_primary/rows/questions?id=${ENTRY_ID}`,
      method: "DELETE",
      // requireAdmin пройден, service_role не настроен → прежний 503.
      passedStatus: 503,
      passedCode: "SERVICE_ROLE_REQUIRED",
    },
    {
      name: "DELETE /admin/questions/:id",
      path: `/questions/${VERSION_ID}`,
      method: "DELETE",
      // gate(CONTENT_MODERATORS) пройден, строки нет → прежний 404.
      passedStatus: 404,
      passedCode: "NOT_FOUND",
    },
    {
      name: "DELETE /admin/homeworks/:id",
      path: `/homeworks/${VERSION_ID}`,
      method: "DELETE",
      // gate(MANAGERS) пройден, ДЗ нет → прежний 404.
      passedStatus: 404,
      passedCode: "NOT_FOUND",
    },
    {
      name: "DELETE /admin/trainer-cards/:id/images/:imageId",
      path: `/trainer-cards/histology-001/images/${VERSION_ID}`,
      method: "DELETE",
      // gate(STRICT_ADMINS) пройден, изображения нет → прежний 404.
      passedStatus: 404,
      passedCode: "NOT_FOUND",
    },
    {
      name: "DELETE /admin/lectures/:id",
      path: "/lectures/lec-demo",
      method: "DELETE",
      // gate(MANAGERS) пройден, лекции нет → прежний 404.
      passedStatus: 404,
      passedCode: "NOT_FOUND",
    },
    {
      name: "DELETE /admin/announcements/:id",
      path: "/announcements/ann-1",
      method: "DELETE",
      // gate(STRICT_ADMINS) пройден, объявления нет → прежний 404.
      passedStatus: 404,
      passedCode: "NOT_FOUND",
    },
  ];

  for (const item of cases) {
    const opts = { method: item.method, token: ADMIN_TOKEN };
    if (item.body !== undefined) opts.body = item.body;

    const prod = await request(app, item.path, { ...opts, env: PROD_BLOCKED });
    assert.equal(prod.status, 403, `${item.name}: prod без флага → 403`);
    assert.equal(prod.body.ok, false);
    assert.equal(prod.body.error.code, "DESTRUCTIVE_ADMIN_BLOCKED", `${item.name}: код ошибки`);
    assert.match(String(prod.body.error.message), /ALLOW_DESTRUCTIVE_ADMIN/, `${item.name}: сообщение объясняет, что делать`);

    const unset = await request(app, item.path, { ...opts, env: {} });
    assert.equal(unset.status, 403, `${item.name}: пустой APP_ENV — fail-closed 403`);
    assert.equal(unset.body.error.code, "DESTRUCTIVE_ADMIN_BLOCKED");

    // 04-rollback отдаёт c.json(fail(...), 501) как есть → код лежит в body.body.error.
    const codeOf = (body) => body?.error?.code ?? body?.body?.error?.code;

    const allowed = await request(app, item.path, { ...opts, env: PROD_ALLOWED });
    assert.equal(allowed.status, item.passedStatus, `${item.name}: с ALLOW_DESTRUCTIVE_ADMIN=1 guard пропускает`);
    assert.equal(codeOf(allowed.body), item.passedCode, `${item.name}: прежняя логика после guard`);

    const dev = await request(app, item.path, { ...opts, env: DEV });
    assert.equal(dev.status, item.passedStatus, `${item.name}: в development guard пропускает`);
    assert.equal(codeOf(dev.body), item.passedCode, `${item.name}: прежняя логика в dev`);
  }
});

test("guard стоит после requireAuth: без токена — 401, а не 403", async () => {
  const { account } = await modules();
  setup();
  const app = new Hono();
  app.route("/", account.default);
  const guest = await request(app, "/account-deletion/sweep", { method: "POST", body: { dry_run: true }, env: PROD_BLOCKED });
  assert.equal(guest.status, 401);
  assert.equal(guest.body.error.code, "UNAUTHORIZED");
});
