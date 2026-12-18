/**
 * BL-4: GET /api/v1/auth/me (фактический маршрут — теневой алиас на routes/me.ts).
 *
 * Клиент читает только булев признак has_uploaded_avatar; сырой avatar_key
 * наружу не отдаётся. Без токена — 401.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.com" };

const SUPABASE_STUB = `
export async function verifyBearerUser(env, authorization) {
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const accessToken = authorization.slice(7).trim();
  if (!accessToken) return null;
  return { user: globalThis.__MBH_AUTH_ME__.user, accessToken };
}
export function createUserClient() {
  return globalThis.__MBH_AUTH_ME__.db;
}
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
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
    if (url.endsWith("/lib/supabase.ts")) {
      return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

function fakeDb({ profile = null } = {}) {
  const state = { user: USER, queries: [] };
  const table = (name) => {
    const query = {
      name,
      select() { return query; },
      eq() { return query; },
      limit() { return query; },
      maybeSingle() {
        state.queries.push(name);
        return Promise.resolve({ data: profile, error: null });
      },
      then(resolve, reject) {
        state.queries.push(name);
        const rows = name === "user_roles" ? [] : name === "group_memberships" ? [] : [];
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
      },
    };
    return query;
  };
  state.db = { from: table };
  return state;
}

async function composeApp(state) {
  globalThis.__MBH_AUTH_ME__ = state;
  const { default: me } = await import("../src/routes/me.ts");
  const app = new Hono();
  // Точная копия регистрации workers/api/src/index.ts:221.
  app.get("/api/v1/auth/me", (c) => {
    const source = c.req.raw;
    const url = new URL(source.url);
    url.pathname = "/";
    const init = { method: source.method, headers: source.headers };
    return me.fetch(new Request(url.toString(), init), c.env);
  });
  return app;
}

test("auth/me: без токена → 401", async () => {
  const state = fakeDb({ profile: null });
  const app = await composeApp(state);

  const response = await app.request("/api/v1/auth/me", {}, {});
  assert.equal(response.status, 401);
});

test("auth/me: профиль без avatar_key → has_uploaded_avatar: false", async () => {
  const state = fakeDb({ profile: { id: USER.id, full_name: "Иванов Иван", avatar_key: null } });
  const app = await composeApp(state);

  const response = await app.request("/api/v1/auth/me", { headers: { Authorization: "Bearer fake-token" } }, {});
  assert.equal(response.status, 200);

  const body = await response.json();
  assert.equal(body.data.user.has_uploaded_avatar, false);
  assert.equal("avatar_key" in body.data.user, false, "сырой ключ хранилища не выводится");
  assert.equal(body.data.user.full_name, "Иванов Иван", "остальные поля профиля сохранены");
});

test("auth/me: профиль с avatar_key → has_uploaded_avatar: true", async () => {
  const state = fakeDb({ profile: { id: USER.id, full_name: "Иванов Иван", avatar_key: "avatars/u1.webp" } });
  const app = await composeApp(state);

  const response = await app.request("/api/v1/auth/me", { headers: { Authorization: "Bearer fake-token" } }, {});
  assert.equal(response.status, 200);

  const body = await response.json();
  assert.equal(body.data.user.has_uploaded_avatar, true);
  assert.equal("avatar_key" in body.data.user, false, "сырой ключ хранилища не выводится");
});
