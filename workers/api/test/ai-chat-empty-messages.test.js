/**
 * pack-372 AI-CHAT-EMPTY-MSG: пустые сообщения клиента в POST /ai/chat
 * (src/routes/ai/chat.ts) не должны доходить до модели.
 *
 * До правки `String(message.content || "").slice(0, 12000)` пропускало `""`, и
 * провайдер отвечал 422 VALIDATION_ERROR, а маппер отдавал клиенту 502. Теперь
 * пустые/пробельные сообщения выбрасываются при сборке chatMessages, а если
 * не осталось ни одного user-сообщения — честный 400 VALIDATION до вызова модели.
 *
 * Поднимается настоящий Hono-роутер `src/routes/ai/chat.ts`. Подменены ровно
 * края: `requireAuth` (фиктивный пользователь), `lib/supabase` (журнал ИИ в
 * памяти), `lib/redis` (квота/всплеск без сети) и модуль провайдера
 * `workers/api/src/lib/legacy-ports/ai-chat.js` (вместо модели — заданный ответ
 * и запись тела запроса). Схема — как в test/ai-chat-quota-ref.test.js.
 *
 * Run: node --test test/ai-chat-empty-messages.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { Hono } from "hono";

const USER = {
  id: "33333333-3333-4333-8333-333333333333",
  email: "student@example.test",
};

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_CHAT__;
  if (!state.user) {
    return c.json({ ok: false, error: { code: "UNAUTHORIZED", message: "Требуется авторизация" }, requestId: "test" }, 401);
  }
  c.set("user", state.user);
  c.set("accessToken", "fake-access-token");
  c.set("supabase", state.db);
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_CHAT__.db; }
export function createUserClient() { return globalThis.__MBH_CHAT__.db; }
export function isConfigured() { return true; }
export async function verifyBearerUser() { return null; }
`;

const REDIS_STUB = `
export function getRedis() { return null; }
export async function rateLimit(env, key, limit, seconds) {
  const state = globalThis.__MBH_CHAT__;
  state.rateCalls.push({ key, limit, seconds });
  if (state.quotaFeature && key.startsWith("ai:day:" + state.quotaFeature + ":")) {
    return { allowed: false, remaining: 0 };
  }
  return { allowed: true, remaining: limit };
}
`;

/**
 * Фейковый провайдер: запоминает тело запроса и возвращает заданный текст.
 * Как и настоящий ai-chat.js, пустое сообщение в контексте считает ошибкой
 * валидации (422 VALIDATION_ERROR) — чтобы тест ловил 502, если фильтр сломан.
 */
const PROVIDER_STUB = `
export async function generateAiCompletion(env, messages, preferredProvider, fetcher, options) {
  const state = globalThis.__MBH_CHAT__;
  state.aiCalls.push({ messages: JSON.parse(JSON.stringify(messages || [])), preferredProvider, options: options || {} });
  const empty = (messages || []).some((message) => !String(message && message.content || "").trim());
  if (empty) {
    const error = new Error("Некорректное сообщение в контексте ИИ");
    error.status = 422;
    error.code = "VALIDATION_ERROR";
    throw error;
  }
  return { content: state.aiResponse, provider: "fake-provider", model: "fake-model" };
}
export function getAiProviderStatus() { return { providers: [], available: false }; }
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
    if (url.endsWith("/workers/api/src/lib/legacy-ports/ai-chat.js")) {
      return { format: "module", source: PROVIDER_STUB, shortCircuit: true };
    }
    // chat.ts → ai/helpers → cns.js → cns-knowledge.json (в wrangler JSON-импорт
    // без атрибута, Node требует его) — отдаём как JS-модуль.
    if (url.endsWith(".json")) {
      const json = readFileSync(fileURLToPath(url), "utf8");
      return { format: "module", source: `export default ${json};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

test.after(() => {
  hooks.deregister();
});

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: chat } = await import("../src/routes/ai/chat.ts");
    const app = new Hono();
    // Тот же путь, что в src/index.ts (v1.route("/ai", gatedModule("tutor", ai))).
    app.route("/api/v1/ai", chat);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

const AI_ANSWER = "Реверберация — циркуляция возбуждения по кольцу нейронов.";

/** Свежее состояние на каждый тест: журнал, счётчики, ответ модели. */
function setup({ user = USER, quotaFeature = null, aiResponse = AI_ANSWER } = {}) {
  const state = { user, logs: [], rateCalls: [], aiCalls: [], quotaFeature, aiResponse };
  state.env = { AI: { run: async () => ({ response: state.aiResponse }) } };
  state.db = {
    from(table) {
      return {
        insert: async (row) => {
          state.logs.push({ table, row });
          return { error: null };
        },
        select() { return this; },
        eq() { return this; },
        maybeSingle: async () => ({ data: null, error: null }),
        limit: async () => ({ data: [], error: null }),
      };
    },
  };
  globalThis.__MBH_CHAT__ = state;
  return state;
}

function post(app, path, body, env) {
  return app.request(
    `/api/v1/ai/${path}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    },
    env,
  );
}

test("(а) единственное сообщение из пробелов → 400 VALIDATION, модель не вызвана", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(app, "chat", { messages: [{ role: "user", content: "   " }] }, state.env);
  assert.equal(response.status, 400, "пустое сообщение — это 400, а не 502 от провайдера");
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "VALIDATION");
  assert.equal(body.error.code === "VALIDATION_ERROR", false, "не 502 VALIDATION_ERROR от маппера");
  assert.equal(body.error.message, "Нужны непустые сообщения");
  assert.equal(state.aiCalls.length, 0, "при пустом диалоге модель не вызывается");
  const log = state.logs.find((entry) => entry.table === "ai_call_log");
  assert.equal(log, undefined, "до провайдера дело не дошло — журнала ИИ нет");
});

test("(а2) пустая строка, перевод строки и отсутствие content — тоже 400 VALIDATION", async () => {
  const app = await compose();

  for (const content of ["", "\n\t  ", undefined, null]) {
    const state = setup();
    const message = content === undefined ? { role: "user" } : { role: "user", content };
    const response = await post(app, "chat", { messages: [message] }, state.env);
    assert.equal(response.status, 400, `content=${JSON.stringify(content)} → 400`);
    const body = await response.json();
    assert.equal(body.error.code, "VALIDATION");
    assert.equal(body.error.message, "Нужны непустые сообщения");
    assert.equal(state.aiCalls.length, 0);
  }
});

test("(б) пустое сообщение рядом с непустым выбрасывается: 200, в модель ушло только непустое", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(app, "chat", {
    messages: [
      { role: "user", content: "привет" },
      { role: "assistant", content: "" },
    ],
  }, state.env);
  assert.equal(response.status, 200, "непустой вопрос проходит как раньше");
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.message.role, "assistant");
  assert.equal(body.data.provider, "fake-provider");

  assert.equal(state.aiCalls.length, 1, "модель позвана один раз");
  const sent = state.aiCalls[0].messages;
  const nonSystem = sent.filter((message) => message.role !== "system");
  assert.deepEqual(nonSystem, [{ role: "user", content: "привет" }], "пустое assistant-сообщение до модели не дошло");
  assert.equal(
    sent.some((message) => String(message.content || "").trim().length === 0),
    false,
    "в переданном модели контексте нет пустых сообщений",
  );
  assert.equal(sent.filter((message) => message.role === "system").length, 1, "ровно один system-блок тьютора");
});

test("(в) пустые сообщения вперемешку с непустыми: 200 и ни одного пустого в запросе к модели", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(app, "chat", {
    messages: [
      { role: "user", content: "   " },
      { role: "user", content: "что такое реверберация?" },
      { role: "assistant", content: "\n\t" },
      { role: "assistant", content: "Реверберация — циркуляция возбуждения." },
      { role: "user", content: "" },
    ],
  }, state.env);
  assert.equal(response.status, 200);
  assert.equal(state.aiCalls.length, 1);

  const sent = state.aiCalls[0].messages;
  const nonSystem = sent.filter((message) => message.role !== "system");
  assert.deepEqual(nonSystem, [
    { role: "user", content: "что такое реверберация?" },
    { role: "assistant", content: "Реверберация — циркуляция возбуждения." },
  ]);
  assert.equal(sent.some((message) => String(message.content || "").trim().length === 0), false);
});

test("(г) только system-сообщение — диалога нет: 400 VALIDATION до модели", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(app, "chat", { messages: [{ role: "system", content: "ты тьютор" }] }, state.env);
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.error.code, "VALIDATION");
  assert.equal(state.aiCalls.length, 0, "без user/assistant модель не вызывается");
});

test("(е) только assistant-сообщение (без user) — 400 VALIDATION до модели", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(app, "chat", {
    messages: [{ role: "assistant", content: "Реверберация — циркуляция возбуждения." }],
  }, state.env);
  assert.equal(response.status, 400, "без user-сообщения вопрос не собирается");
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "VALIDATION");
  assert.equal(state.aiCalls.length, 0, "без user-сообщения модель не вызывается");
  const log = state.logs.find((entry) => entry.table === "ai_call_log");
  assert.equal(log, undefined, "до провайдера дело не дошло — журнала ИИ нет");
});

test("(д) пустой массив messages:[] — по-прежнему 400 «Нужен messages[]» без вызова модели", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(app, "chat", { messages: [] }, state.env);
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "VALIDATION");
  assert.equal(body.error.message, "Нужен messages[]");
  assert.equal(state.aiCalls.length, 0);

  // Без поля messages — тот же ответ, что и раньше.
  const missing = await post(app, "chat", {}, state.env);
  assert.equal(missing.status, 400);
  assert.equal((await missing.json()).error.message, "Нужен messages[]");
  assert.equal(state.aiCalls.length, 0);
});
