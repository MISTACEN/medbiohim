/**
 * QA54-SESSION-EXPIRY + QA54-SLOW-API (волна 54):
 *  - сбой/таймаут Supabase Auth в verifyBearerUser → 503 AUTH_UPSTREAM, а не
 *    401 «сессия истекла» (иначе клиент выглядит разлогиненным при 522 GoTrue);
 *  - повторный requireAuth (gatedModule + внутренний маршрут) не делает второй
 *    сетевой getUser — проверка сессии одна на запрос.
 *
 * Run: cd workers/api && node --test test/auth-upstream-verify.test.js
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@supabase/supabase-js") {
      return { url: "virtual:supabase-js", shortCircuit: true };
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* fall through */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "virtual:supabase-js") {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          export function createClient() {
            return { auth: { getUser: (...args) => globalThis.__MBH_GET_USER__(...args) } };
          }
        `,
      };
    }
    return nextLoad(url, context);
  },
});
after(() => hooks.deregister());

const { Hono } = await import("hono");
const { requireAuth } = await import("../src/middleware/auth.ts");

const ENV = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "anon-key" };
const USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.com" };

function makeApp() {
  const app = new Hono();
  app.use("*", requireAuth);
  app.get("/one", (c) => c.json({ ok: true, id: c.get("user").id }));
  // Второй requireAuth — как во вложенных маршрутах (/subjects, /me).
  app.get("/two", requireAuth, (c) => c.json({ ok: true, id: c.get("user").id }));
  return app;
}

test("сбой GoTrue (522/сеть) → 503 AUTH_UPSTREAM, а не 401", async () => {
  const app = makeApp();
  globalThis.__MBH_GET_USER__ = async () => ({
    data: { user: null },
    error: { name: "AuthRetryableFetchError", status: 522, message: "HTTP 522" },
  });
  const response = await app.request("/one", { headers: { Authorization: "Bearer token" } }, ENV);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error.code, "AUTH_UPSTREAM");
});

test("оборванный по таймауту getUser (исключение) → 503 AUTH_UPSTREAM", async () => {
  const app = makeApp();
  globalThis.__MBH_GET_USER__ = async () => {
    throw Object.assign(new Error("The operation was aborted"), { name: "AuthRetryableFetchError", status: 0 });
  };
  const response = await app.request("/one", { headers: { Authorization: "Bearer token" } }, ENV);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "AUTH_UPSTREAM");
});

test("отвергнутый токен (401 от GoTrue) остаётся 401 UNAUTHORIZED", async () => {
  const app = makeApp();
  globalThis.__MBH_GET_USER__ = async () => ({
    data: { user: null },
    error: { name: "AuthApiError", status: 401, message: "invalid JWT" },
  });
  const response = await app.request("/one", { headers: { Authorization: "Bearer bad" } }, ENV);
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.code, "UNAUTHORIZED");
});

test("двойной requireAuth вызывает getUser один раз", async () => {
  const app = makeApp();
  let calls = 0;
  globalThis.__MBH_GET_USER__ = async () => {
    calls += 1;
    return { data: { user: USER }, error: null };
  };
  const response = await app.request("/two", { headers: { Authorization: "Bearer good" } }, ENV);
  assert.equal(response.status, 200);
  assert.equal(calls, 1, "проверка сессии должна быть одна на запрос");
});
