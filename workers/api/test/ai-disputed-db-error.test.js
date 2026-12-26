/**
 * F15 (pack-369): сетевой сбой БД в /ai/disputed — честный 503 DB_ERROR,
 * а не сырой 500/необработанное исключение.
 *
 * Поднят настоящий Hono-роутер `src/routes/ai/disputed.ts`; подменены края:
 * middleware/auth (пользователь + user-клиент), lib/supabase (service-клиент),
 * lib/redis (rateLimit без сети).
 *
 * Run: node --test test/ai-disputed-db-error.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";
import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.test" };
const QUESTION_ID = "22222222-2222-4222-8222-222222222222";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_DISPUTED__;
  c.set("user", state.user);
  c.set("supabase", state.userDb);
  c.set("accessToken", "fake-access-token");
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_DISPUTED__.serviceDb; }
export function createUserClient() { return globalThis.__MBH_DISPUTED__.userDb; }
export function isConfigured() { return true; }
`;

const REDIS_STUB = `
export function getRedis() { return null; }
export async function rateLimit() { return { allowed: true, remaining: 19 }; }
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

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: disputed } = await import("../src/routes/ai/disputed.ts");
    const app = new Hono();
    app.route("/api/v1/ai", disputed);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

/** Builder в духе supabase-js: цепочка методов + maybeSingle/then. */
function builder({ single, list }) {
  const b = {
    select: () => b,
    eq: () => b,
    is: () => b,
    order: () => b,
    limit: () => b,
    insert: () => b,
    maybeSingle: async () => single ?? { data: null, error: null },
  };
  b.then = (resolve, reject) => Promise.resolve(list ?? { data: [], error: null }).then(resolve, reject);
  return b;
}

/** Клиент, у которого from() бросает. */
const throwingDb = () => ({ from: () => { throw new Error("boom"); } });

/** Клиент: questions → ok, insert → bросает при maybeSingle. */
const insertThrowingDb = () => ({
  from(table) {
    if (table === "questions") return builder({ single: { data: { id: QUESTION_ID }, error: null } });
    const b = builder({ single: { data: null, error: null } });
    b.maybeSingle = async () => { throw new Error("boom insert"); };
    return b;
  },
});

/** Здоровый клиент: question есть, insert отвечает строкой. */
const healthyServiceDb = () => ({
  from(table) {
    if (table === "questions") return builder({ single: { data: { id: QUESTION_ID }, error: null } });
    return builder({
      single: { data: { id: "33333333-3333-4333-8333-333333333333", question_id: QUESTION_ID, status: "pending", created_at: "2026-12-26T00:00:00.000Z" }, error: null },
    });
  },
});

function setup({ serviceDb = throwingDb(), userDb = throwingDb(), user = USER } = {}) {
  const state = { user, serviceDb, userDb };
  globalThis.__MBH_DISPUTED__ = state;
  return state;
}

async function post(app, body) {
  return app.request("/api/v1/ai/disputed", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }, {});
}

async function get(app) {
  return app.request("/api/v1/ai/disputed", { method: "GET" }, {});
}

const BODY = { question_id: QUESTION_ID, dispute_reason: "эталон расходится с разбором" };

test("F15: POST — исключение service-клиента даёт 503 DB_ERROR (а не 500)", async () => {
  setup({ serviceDb: throwingDb() });
  const app = await compose();
  const response = await post(app, BODY);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "DB_ERROR");
  assert.match(body.error.message, /Не удалось проверить вопрос/);
});

test("F15: POST — исключение на insert даёт 503 DB_ERROR", async () => {
  setup({ serviceDb: insertThrowingDb() });
  const app = await compose();
  const response = await post(app, BODY);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "DB_ERROR");
  assert.match(body.error.message, /Не удалось сохранить спорный вопрос/);
});

test("F15: GET — исключение user-клиента даёт 503 DB_ERROR (а не 500)", async () => {
  setup({ userDb: throwingDb() });
  const app = await compose();
  const response = await get(app);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "DB_ERROR");
  assert.match(body.error.message, /Не удалось загрузить очередь спорных вопросов/);
});

test("F15: здоровая БД — POST 201 и GET 200, логика не изменилась", async () => {
  setup({ serviceDb: healthyServiceDb(), userDb: { from: () => builder({ list: { data: [], error: null } }) } });
  const app = await compose();
  const created = await post(app, BODY);
  assert.equal(created.status, 201);
  const createdBody = await created.json();
  assert.equal(createdBody.ok, true);
  assert.equal(createdBody.data.disputed.status, "pending");

  const listed = await get(app);
  assert.equal(listed.status, 200);
  const listedBody = await listed.json();
  assert.equal(listedBody.ok, true);
  assert.deepEqual(listedBody.data.items, []);
});

test("F15: исходник — три try/catch с тегами [ai:disputed:*], файл не раздут", async () => {
  const source = await readFile(new URL("../src/routes/ai/disputed.ts", import.meta.url), "utf8");
  for (const tag of ["[ai:disputed:question]", "[ai:disputed:insert]", "[ai:disputed:list]"]) {
    assert.ok(source.includes(tag), `нет console.error с тегом ${tag}`);
  }
  assert.ok(source.split("\n").length <= 165, "disputed.ts раздут сверх бюджета (было 126 строк)");
});
