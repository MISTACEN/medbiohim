/**
 * QA56-AI-PROVIDERS-REASON: поведенческие тесты GET /ai/providers.
 *
 * Поднимается настоящий роутер `src/routes/ai/providers.ts` с настоящими
 * `middleware/auth.ts` (requireAuth), `lib/permissions.ts` и
 * `workers/api/src/lib/legacy-ports/ai-chat.js` (getAiProviderStatus).
 * Подменены только край `lib/supabase.ts` (bearer/клиент) и `lib/redis.ts`
 * (пустой кэш проб/моделей), плюс global fetch офлайн.
 *
 * Проверяем поведение, а не текст исходника:
 *  - студент не видит billing-текст OpenRouter («нет средств», «пополните»,
 *    HTTP 402) и детали degraded-пробы — только нейтральное
 *    «Провайдер временно недоступен»;
 *  - админ видит полный текст причины (диагностика);
 *  - форма ответа (набор ключей провайдера и конверта) прежняя;
 *  - техническая пометка доступного провайдера (gemini, регион RU) студенту
 *    не показывается, админу остаётся;
 *  - своя модель (custom) не маскируется — причина пользовательская;
 *  - сбой чтения ролей трактуется как студент (без утечек).
 *
 * Run: node --test test/ai-providers-reason.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";

import { Hono } from "hono";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

const ADMIN = { id: "22222222-2222-4222-8222-222222222222", email: "admin@example.test" };
const STUDENT = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.test" };
const ADMIN_TOKEN = "admin-token";
const STUDENT_TOKEN = "student-token";

const NEUTRAL = "Провайдер временно недоступен";
const BILLING_REASON = "OpenRouter: на аккаунте нет средств (HTTP 402) — пополните баланс или выберите другого провайдера";

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_PROVIDERS__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const user = state.tokens[token];
  if (!user) return null;
  return { user, accessToken: token };
}
export function createUserClient(_env, accessToken) {
  return globalThis.__MBH_PROVIDERS__.dbFor(accessToken);
}
export function createServiceClient() {
  return globalThis.__MBH_PROVIDERS__.dbFor("service");
}
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() { return null; }
export function isConfigured() { return true; }
`;

const REDIS_STUB = `
export function getRedis() {
  const state = globalThis.__MBH_PROVIDERS__;
  if (!state || !state.redis) return null;
  return {
    async get(key) { return state.redis[key] ?? null; },
    async set(key, value) { state.redis[key] = String(value); },
  };
}
export async function rateLimit() { return { allowed: true }; }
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
    // cns.js (через barrel helpers) импортирует JSON без import attribute —
    // в Node отдаём его как ESM-модуль с default-экспортом.
    if (url.endsWith(".json")) {
      const text = readFileSync(new URL(url), "utf8");
      return { format: "module", source: `export default ${text};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/** Мини-клиент Supabase: user_roles отдаёт роли токена, user_ai_configs — конфиг BYOM. */
function makeDb({ roles, aiConfig, rolesError = null, kind }) {
  function from(table) {
    const api = {
      select() {
        return api;
      },
      eq() {
        return api;
      },
      limit() {
        return api;
      },
      maybeSingle() {
        if (table === "user_ai_configs") {
          return Promise.resolve({ data: aiConfig ? { ...aiConfig } : null, error: null });
        }
        return Promise.resolve({ data: null, error: null });
      },
      then(onFulfilled, onRejected) {
        if (table === "user_roles") {
          if (rolesError) return Promise.resolve({ data: null, error: { message: rolesError } }).then(onFulfilled, onRejected);
          return Promise.resolve({
            data: (roles || []).map((code) => ({ roles: { code } })),
            error: null,
          }).then(onFulfilled, onRejected);
        }
        return Promise.resolve({ data: [], error: null }).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return { from, kind };
}

/** Свежее состояние на каждый тест. */
function setup({ rolesByToken = {}, redis = {}, aiConfig = null, rolesError = null } = {}) {
  const state = {
    tokens: { [ADMIN_TOKEN]: ADMIN, [STUDENT_TOKEN]: STUDENT },
    rolesByToken: {
      [ADMIN_TOKEN]: ["admin"],
      [STUDENT_TOKEN]: ["student"],
      ...rolesByToken,
    },
    redis: { ...redis },
    aiConfig,
    rolesError,
    dbFor(accessToken) {
      if (accessToken === "service") return makeDb({ roles: ["service_role"], aiConfig: null, kind: "service" });
      return makeDb({ roles: state.rolesByToken[accessToken] || [], aiConfig: state.aiConfig, rolesError: state.rolesError, kind: `user:${accessToken}` });
    },
  };
  globalThis.__MBH_PROVIDERS__ = state;
  return state;
}

const originalFetch = globalThis.fetch;
test.beforeEach(() => {
  // listProviderModels ходит в сеть за живым списком моделей — в тесте офлайн.
  globalThis.fetch = async () => {
    throw new Error("offline test");
  };
});
test.afterEach(() => {
  globalThis.fetch = originalFetch;
});

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: ai } = await import("../src/routes/ai/providers.ts");
    const app = new Hono();
    // Как в index.ts: v1.route("/", ai).
    app.route("/", ai);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path, { token, env = {} } = {}) {
  const app = await compose();
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await app.request(path, { headers }, env);
  const body = await response.json();
  return { status: response.status, body };
}

const BILLING_ENV = {
  OPENROUTER_API_KEY: "test-key",
  OPENROUTER_MODEL: "openai/gpt-4o-mini",
  OPENROUTER_BILLING_BLOCKED: "true",
};

test("студент не видит billing-reason OpenRouter: только нейтральное «Провайдер временно недоступен»", async () => {
  setup();

  const res = await request("/providers", { token: STUDENT_TOKEN, env: BILLING_ENV });
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);

  const openrouter = res.body.data.providers.openrouter;
  assert.equal(openrouter.configured, true);
  assert.equal(openrouter.available, false, "провайдер остаётся недоступным");
  assert.equal(openrouter.reason, NEUTRAL);

  const raw = JSON.stringify(res.body);
  assert.doesNotMatch(raw, /нет средств/i);
  assert.doesNotMatch(raw, /пополните/i);
  assert.doesNotMatch(raw, /баланс/i);
  assert.doesNotMatch(raw, /402/);
  assert.doesNotMatch(raw, /openrouter:/i, "текст причины не называет провайдера");
});

test("админ видит полный billing-reason OpenRouter как есть", async () => {
  setup();

  const res = await request("/providers", { token: ADMIN_TOKEN, env: BILLING_ENV });
  assert.equal(res.status, 200);
  const openrouter = res.body.data.providers.openrouter;
  assert.equal(openrouter.available, false);
  assert.equal(openrouter.reason, BILLING_REASON);
  assert.match(openrouter.reason, /нет средств/);
  assert.match(openrouter.reason, /пополните баланс/);
  assert.match(openrouter.reason, /HTTP 402/);
});

test("форма ответа прежняя: конверт, ключи провайдера и остальные поля не меняются", async () => {
  setup();
  const student = await request("/providers", { token: STUDENT_TOKEN, env: BILLING_ENV });
  const admin = await request("/providers", { token: ADMIN_TOKEN, env: BILLING_ENV });

  assert.deepEqual(Object.keys(student.body).sort(), ["data", "ok", "requestId"]);
  assert.equal(student.body.ok, true);
  assert.deepEqual(Object.keys(student.body.data).sort(), ["default", "providers", "region"]);
  assert.equal(student.body.data.region, admin.body.data.region);
  assert.equal(student.body.data.default, admin.body.data.default);

  const providerKeys = ["available", "configured", "model", "models", "reason", "referer"];
  assert.deepEqual(Object.keys(student.body.data.providers.openrouter).sort(), providerKeys);
  assert.deepEqual(Object.keys(admin.body.data.providers.openrouter).sort(), providerKeys);
  assert.equal(student.body.data.providers.openrouter.model, admin.body.data.providers.openrouter.model);
  assert.deepEqual(student.body.data.providers.openrouter.models, admin.body.data.providers.openrouter.models);
  assert.equal(student.body.data.providers.openrouter.referer, admin.body.data.providers.openrouter.referer);
});

test("degraded-проба: детали HTTP-кода/диагностики скрыты от студента, админу видны", async () => {
  setup({
    redis: {
      "ai:probe:groq": JSON.stringify({ ok: false, detail: "http 429" }),
    },
  });
  const env = { GROQ_API_KEY: "test-key", GROQ_MODEL: "openai/gpt-oss-20b" };

  const student = await request("/providers", { token: STUDENT_TOKEN, env });
  const groqStudent = student.body.data.providers.groq;
  assert.equal(groqStudent.available, false, "провайдер помечен недоступным");
  assert.equal(groqStudent.reason, NEUTRAL);
  assert.doesNotMatch(JSON.stringify(student.body), /429|degraded|diagnostics/i);

  const admin = await request("/providers", { token: ADMIN_TOKEN, env });
  const groqAdmin = admin.body.data.providers.groq;
  assert.equal(groqAdmin.available, false);
  assert.match(groqAdmin.reason, /^degraded: http 429 — проверьте \/ai\/diagnostics$/);
});

test("техническая пометка доступного провайдера (gemini, регион RU): студенту null, админу текст", async () => {
  setup();
  const env = { GEMINI_API_KEY: "test-key", GEMINI_MODEL: "gemini-2.5-flash" };

  const student = await request("/providers", { token: STUDENT_TOKEN, env });
  const geminiStudent = student.body.data.providers.gemini;
  assert.equal(geminiStudent.available, true, "доступность не меняется");
  assert.equal(geminiStudent.reason, null);
  assert.doesNotMatch(JSON.stringify(student.body), /регион backend ru|прокси/i);

  const admin = await request("/providers", { token: ADMIN_TOKEN, env });
  const geminiAdmin = admin.body.data.providers.gemini;
  assert.equal(geminiAdmin.available, true);
  assert.match(geminiAdmin.reason, /Регион backend RU/);
});

test("своя модель (custom) не маскируется: причина пользовательская", async () => {
  setup({ aiConfig: { provider: "openai", model: "my-model", prefer_own: true, key_hint: "abcd" } });

  const res = await request("/providers", { token: STUDENT_TOKEN, env: BILLING_ENV });
  const custom = res.body.data.providers.custom;
  assert.ok(custom, "custom-провайдер в ответе");
  assert.equal(custom.reason, "своя модель (OpenAI-compatible) · ···abcd");
  assert.equal(res.body.data.default, "custom");
});

test("сбой чтения ролей трактуется как студент: billing-текст не утекает", async () => {
  setup({ rolesError: "connection refused" });

  const res = await request("/providers", { token: ADMIN_TOKEN, env: BILLING_ENV });
  assert.equal(res.status, 200);
  const openrouter = res.body.data.providers.openrouter;
  assert.equal(openrouter.reason, NEUTRAL);
  assert.doesNotMatch(JSON.stringify(res.body), /нет средств|пополните|402/i);
});

test("без токена: 401, маршрут остаётся requireAuth; /diagnostics — requireAdmin", async () => {
  setup();

  const res = await request("/providers", { env: BILLING_ENV });
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, "UNAUTHORIZED");

  // Исходник: студенческий маршрут не закрыт админом, диагностика — закрыта,
  // маскирование вызывается после проб и до добавления custom.
  const route = await source("../src/routes/ai/providers.ts");
  assert.match(route, /ai\.get\("\/providers", requireAuth/);
  assert.match(route, /ai\.get\("\/diagnostics", requireAdmin/);
  assert.match(route, /callerRoles\(c\.get\("supabase"\), c\.get\("user"\)\.id\)/);
  assert.match(route, /maskProviderReasons\(status, isAdmin\)/);
  assert.match(route, /PROVIDER_UNAVAILABLE_REASON = "Провайдер временно недоступен"/);
});
