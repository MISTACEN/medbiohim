/**
 * AUDIT-WORKER-AUTH 4.2: POST /auth/refresh — единственный /auth/* без
 * rate limit. Теперь он ограничен по IP так же, как /login: 20 запросов за
 * 60 секунд (ключ `auth:refresh:<ip>`).
 *
 * Поднимается настоящий Hono-роутер `registerSessionRoutes` с настоящим
 * обработчиком; подменены только края `lib/supabase.ts` (клиент Supabase) и
 * `lib/redis.ts` (rateLimit) — так тест видит и порядок вызовов, и аргументы
 * лимита.
 *
 * Run: node --test test/auth-refresh-ratelimit.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const SUPABASE_STUB = `
export async function verifyBearerUser() { return null; }
export function createUserClient() { return null; }
export function createServiceClient() { return null; }
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() {
  return globalThis.__MBH_REFRESH__.anon;
}
export function isConfigured() { return true; }
`;

const REDIS_STUB = `
export async function rateLimit(_env, key, limit, windowSeconds) {
  const state = globalThis.__MBH_REFRESH__;
  state.rateCalls.push({ key, limit, windowSeconds });
  return state.rateAllowed === false
    ? { allowed: false, remaining: 0 }
    : { allowed: true, remaining: limit };
}
export function getRedis() { return null; }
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
    if (url.endsWith("/lib/redis.ts")) return { format: "module", source: REDIS_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

function setup({ rateAllowed = true, refreshResult } = {}) {
  const state = {
    rateAllowed,
    rateCalls: [],
    refreshCalls: [],
    anon: {
      auth: {
        async refreshSession(payload) {
          state.refreshCalls.push(payload);
          return refreshResult ?? { data: null, error: { message: "invalid" } };
        },
      },
    },
  };
  globalThis.__MBH_REFRESH__ = state;
  return state;
}

let appPromise = null;
async function app() {
  if (!appPromise) {
    appPromise = import("../src/routes/auth/01-session.ts").then((mod) => {
      const instance = new Hono();
      mod.registerSessionRoutes(instance);
      return instance;
    });
  }
  return appPromise;
}

async function postRefresh({ ip = "203.0.113.7", body } = {}) {
  const instance = await app();
  const headers = { "content-type": "application/json", "cf-connecting-ip": ip };
  const response = await instance.request(
    "/refresh",
    {
      method: "POST",
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    },
    {},
  );
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

test("POST /auth/refresh: лимит исчерпан → 429 RATE_LIMIT, Supabase не вызывается", async () => {
  const state = setup({ rateAllowed: false });
  const res = await postRefresh({ body: { refresh_token: "rt-1" } });

  assert.equal(res.status, 429);
  assert.equal(res.body.ok, false);
  assert.equal(res.body.error.code, "RATE_LIMIT");
  assert.equal(state.refreshCalls.length, 0, "при отказе лимита refreshSession не вызывается");
  assert.deepEqual(state.rateCalls, [{ key: "auth:refresh:203.0.113.7", limit: 20, windowSeconds: 60 }]);
});

test("POST /auth/refresh: лимит по IP как у /login, затем прежний обмен токена", async () => {
  const state = setup({
    refreshResult: {
      data: {
        session: {
          access_token: "access-1",
          refresh_token: "refresh-1",
          expires_in: 3600,
          expires_at: 1_800_000_000,
          token_type: "bearer",
          user: { id: "u-1", email: "u@example.test", app_metadata: { role: "authenticated" } },
        },
      },
      error: null,
    },
  });
  const res = await postRefresh({ body: { refresh_token: "rt-1" }, ip: "198.51.100.9" });

  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.data.access_token, "access-1");
  assert.deepEqual(state.rateCalls, [{ key: "auth:refresh:198.51.100.9", limit: 20, windowSeconds: 60 }]);
  assert.deepEqual(state.refreshCalls, [{ refresh_token: "rt-1" }]);
});

test("POST /auth/refresh: лимит проверяется до валидации тела", async () => {
  const state = setup({ rateAllowed: false });
  const res = await postRefresh({});

  assert.equal(res.status, 429, "без refresh_token при исчерпанном лимите — 429, а не 400");
  assert.equal(res.body.error.code, "RATE_LIMIT");
  assert.equal(state.rateCalls.length, 1);
  assert.equal(state.refreshCalls.length, 0);
});

test("POST /auth/refresh: в пределах лимита пустой refresh_token по-прежнему 400 VALIDATION", async () => {
  const state = setup({ rateAllowed: true });
  const res = await postRefresh({ body: {} });

  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, "VALIDATION");
  assert.equal(state.rateCalls.length, 1);
  assert.equal(state.refreshCalls.length, 0);
});
