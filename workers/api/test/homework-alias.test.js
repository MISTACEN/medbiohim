/**
 * HOMEWORK-ALIAS-TEST: `/api/v1/homework` (единственное число) — совместимый
 * алиас канонического `/api/v1/homeworks` (PR #20).
 *
 * В `src/index.ts` оба пути монтируются одним и тем же роутером `homework`:
 *   v1.route("/homeworks", studentOnly(homework));
 *   v1.route("/homework", studentOnly(homework));
 * Поэтому единственное число обязано вести себя как множественное и не
 * отвечать 501 (ROUTE_NOT_MIGRATED).
 *
 * Целиком `src/index.ts` в `node --test` не импортируется (там JSON-импорт без
 * import attribute, который понимает только бандлер), поэтому тест:
 *  - проверяет в исходнике `index.ts` обе строки регистрации алиаса;
 *  - поднимает тот же `studentOnly(homework)` (настоящие `requireAuth` и
 *    `teacherBlock`, подменён только край `lib/supabase.ts`) на
 *    `/api/v1/homeworks` и `/api/v1/homework` и сравнивает ответы.
 *
 * Run: node --test test/homework-alias.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";

import { Hono } from "hono";

const indexSource = await readFile(new URL("../src/index.ts", import.meta.url), "utf8");

const STUDENT = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.test" };
const TOKENS = { "student-token": STUDENT };

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_HOMEWORK_ALIAS__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const user = state.tokens[token];
  if (!user) return null;
  return { user, accessToken: token };
}
export function createUserClient() { return globalThis.__MBH_HOMEWORK_ALIAS__.db; }
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() { return globalThis.__MBH_HOMEWORK_ALIAS__.db; }
export function createServiceClient() { return globalThis.__MBH_HOMEWORK_ALIAS__.db; }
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

/** Пустой Supabase-клиент: любая цепочка фильтров резолвится в пустые строки. */
function emptyDb() {
  return {
    from() {
      const api = {
        select() { return api; },
        eq() { return api; },
        is() { return api; },
        in() { return api; },
        not() { return api; },
        order() { return api; },
        limit() { return api; },
        maybeSingle() { return Promise.resolve({ data: null, error: null }); },
        single() { return Promise.resolve({ data: null, error: null }); },
        then(onFulfilled, onRejected) {
          return Promise.resolve({ data: [], error: null, count: 0 }).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
}

function setup() {
  globalThis.__MBH_HOMEWORK_ALIAS__ = { tokens: { ...TOKENS }, db: emptyDb() };
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: homework } = await import("../src/routes/homework.ts");
    const { requireAuth } = await import("../src/middleware/auth.ts");
    const { teacherBlock } = await import("../src/lib/module-access.ts");
    // Тот же studentOnly, что в index.ts: requireAuth + teacherBlock + route.
    const studentOnly = (router) => {
      const wrapped = new Hono();
      wrapped.use("*", requireAuth);
      wrapped.use("*", teacherBlock());
      wrapped.route("/", router);
      return wrapped;
    };
    const app = new Hono();
    app.route("/api/v1/homeworks", studentOnly(homework));
    app.route("/api/v1/homework", studentOnly(homework));
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path, { method = "GET", token, body } = {}) {
  const app = await compose();
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, {});
  return { status: response.status, body: await response.json() };
}

const HW_ID = "33333333-3333-4333-8333-333333333333";

test("index.ts монтирует /homework и /homeworks одним роутером homework", () => {
  assert.match(indexSource, /v1\.route\("\/homeworks",\s*studentOnly\(homework\)\);/);
  assert.match(indexSource, /v1\.route\("\/homework",\s*studentOnly\(homework\)\);/);
});

test("без токена /api/v1/homework ведёт себя как /homeworks: 401, не 501", async () => {
  setup();
  for (const suffix of ["", `/${HW_ID}/submissions`]) {
    const singular = await request(`/api/v1/homework${suffix}`);
    const plural = await request(`/api/v1/homeworks${suffix}`);
    assert.equal(singular.status, plural.status, suffix);
    assert.equal(singular.status, 401, suffix);
    assert.notEqual(singular.status, 501, suffix);
    assert.equal(singular.body.error?.code, plural.body.error?.code, suffix);
  }
});

test("студент: GET /api/v1/homework отдаёт тот же список, что /homeworks (200, не 501)", async () => {
  setup();
  const singular = await request("/api/v1/homework", { token: "student-token" });
  const plural = await request("/api/v1/homeworks", { token: "student-token" });
  assert.equal(singular.status, 200);
  assert.equal(singular.status, plural.status);
  assert.notEqual(singular.status, 501);
  assert.equal(singular.body.ok, true);
  assert.deepEqual(singular.body.data, plural.body.data);
  assert.deepEqual(singular.body.data.items, []);
});

test("подмаршрут POST /api/v1/homework/:id/submit валидирует так же, как /homeworks", async () => {
  setup();
  const singular = await request(`/api/v1/homework/${HW_ID}/submit`, { method: "POST", token: "student-token", body: { text_answer: "ответ" } });
  const plural = await request(`/api/v1/homeworks/${HW_ID}/submit`, { method: "POST", token: "student-token", body: { text_answer: "ответ" } });
  assert.equal(singular.status, plural.status);
  assert.notEqual(singular.status, 501);
  assert.equal(singular.body.error?.code, plural.body.error?.code);
});
