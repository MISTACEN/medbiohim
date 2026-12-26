/**
 * pack-360 AI-CHAT-QUOTA-REF: суточные квоты и эталон в user-части промпта
 * для POST /ai/oral-evaluate и POST /ai/check-answer (src/routes/ai/chat.ts).
 *
 * Поднимается настоящий Hono-роутер `src/routes/ai/chat.ts`. Подменены ровно
 * края: `requireAuth` (фиктивный пользователь), `lib/supabase` (журнал ИИ в
 * памяти), `lib/redis` (квота и всплеск без сети) и модуль провайдера
 * `workers/api/src/lib/legacy-ports/ai-chat.js` (вместо модели — заданный
 * ответ и запись тела запроса). Проверяется поведение: 429 при исчерпанной
 * квоте без вызова модели и раскладка промпта oral-evaluate (эталона нет в
 * system-части, он в user-части).
 *
 * Run: node --test test/ai-chat-quota-ref.test.js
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

/**
 * Квота и всплеск без Redis. `quotaFeature` имитирует исчерпанный день для
 * одной фичи: отказывает только ключ `ai:day:<feature>:*`, всплеск жив.
 */
const REDIS_STUB = `
export function getRedis() { return null; }
export async function rateLimit(env, key, limit, seconds) {
  const state = globalThis.__MBH_CHAT__;
  state.rateCalls.push({ key, limit, seconds });
  if (state.quotaFeature && key.startsWith("ai:day:" + state.quotaFeature + ":")) {
    return { allowed: false, remaining: 0 };
  }
  if (state.burstExhausted && key.startsWith(state.burstPrefix)) {
    return { allowed: false, remaining: 0 };
  }
  return { allowed: true, remaining: limit };
}
`;

/** Фейковый провайдер: запоминает тело запроса и возвращает заданный текст. */
const PROVIDER_STUB = `
export async function generateAiCompletion(env, messages, preferredProvider, fetcher, options) {
  const state = globalThis.__MBH_CHAT__;
  state.aiCalls.push({ messages: JSON.parse(JSON.stringify(messages || [])), preferredProvider, options: options || {} });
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
    // без атрибута, Node требует его) — отдаём как JS-модуль, как versions-reports.test.js.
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

const QUESTION = "Что такое реверберация возбуждения?";
const REFERENCE = "ЭТАЛОН-МАРКЕР-360: реверберация — циркуляция возбуждения по кольцу нейронов, поддерживающая сигнал после прекращения стимула.";
const ANSWER = "Сигнал продолжает ходить по кругу нейронов, когда стимул уже убрали.";
const ORAL_VERDICT = JSON.stringify({
  score: 8,
  verdict: "Принято — главное названо",
  missed: [],
  mistakes: [],
  follow_up: "Какие ионы участвуют в проведении?",
});
const CHECK_VERDICT = JSON.stringify({
  correct: "Реверберация",
  verdict: "key",
  why: "Ключ согласуется с курсом",
  quote: "",
});

/** Свежее состояние на каждый тест: журнал, счётчики, ответ модели. */
function setup({ user = USER, quotaFeature = null, burstExhausted = false, burstPrefix = "ai:", aiResponse = ORAL_VERDICT, env, ...rest } = {}) {
  const state = {
    user,
    logs: [],
    rateCalls: [],
    aiCalls: [],
    quotaFeature,
    burstExhausted,
    burstPrefix,
    aiResponse,
    ...rest,
  };
  state.env = env !== undefined ? env : { AI: { run: async () => ({ response: state.aiResponse }) } };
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

const oralBody = (overrides = {}) => ({ question: QUESTION, reference: REFERENCE, answer: ANSWER, ...overrides });
const checkBody = (overrides = {}) => ({
  question: "Какой потенциал поддерживает реверберация?",
  key: "ВПСП кольца нейронов",
  chosen: "ВПСП",
  options: ["ВПСП", "ТПСП"],
  ...overrides,
});

test("(а) исчерпанная квота oral_exam — /oral-evaluate отвечает 429 и не зовёт модель", async () => {
  const state = setup({ quotaFeature: "oral_exam" });
  const app = await compose();

  const response = await post(app, "oral-evaluate", oralBody(), state.env);
  assert.equal(response.status, 429);
  const body = await response.json();
  assert.equal(body.error.code, "AI_DAILY_LIMIT");
  assert.match(body.error.message, /Дневной лимит/);
  assert.match(body.error.message, /40 в сутки/);

  assert.equal(state.aiCalls.length, 0, "квота проверяется до вызова модели");
  const quotaCall = state.rateCalls.find((call) => call.key.startsWith("ai:day:oral_exam:"));
  assert.ok(quotaCall, "маршрут спрашивает квоту oral_exam");
  const log = state.logs.find((entry) => entry.table === "ai_call_log");
  assert.ok(log, "отказ по квоте виден в журнале");
  assert.equal(log.row.outcome, "rate_limited");
  assert.equal(log.row.feature, "oral_exam");
  assert.equal(log.row.route, "POST /ai/oral-evaluate");
});

test("(б) исчерпанная квота tutor_chat — /check-answer отвечает 429 и не зовёт модель", async () => {
  const state = setup({ quotaFeature: "tutor_chat", aiResponse: CHECK_VERDICT });
  const app = await compose();

  const response = await post(app, "check-answer", checkBody(), state.env);
  assert.equal(response.status, 429);
  const body = await response.json();
  assert.equal(body.error.code, "AI_DAILY_LIMIT");
  assert.match(body.error.message, /Дневной лимит/);
  assert.match(body.error.message, /150 в сутки/);

  assert.equal(state.aiCalls.length, 0, "квота проверяется до вызова модели");
  assert.ok(state.rateCalls.some((call) => call.key.startsWith("ai:day:tutor_chat:")), "маршрут спрашивает квоту tutor_chat");
  const log = state.logs.find((entry) => entry.table === "ai_call_log");
  assert.ok(log, "отказ по квоте виден в журнале");
  assert.equal(log.row.outcome, "rate_limited");
  assert.equal(log.row.feature, "tutor_chat");
  assert.equal(log.row.route, "POST /ai/check-answer");
});

test("(в) /oral-evaluate: эталон в user-части промпта, а не в system", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(app, "oral-evaluate", oralBody(), state.env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.score, 8);

  assert.equal(state.aiCalls.length, 1, "модель позвана один раз");
  const messages = state.aiCalls[0].messages;
  const system = messages.filter((message) => message.role === "system");
  const user = messages.filter((message) => message.role === "user");
  assert.equal(system.length, 1, "ровно один system-блок");
  assert.equal(user.length, 1, "ровно одна user-часть");

  const systemText = system[0].content;
  const userText = user[0].content;

  assert.equal(systemText.includes(REFERENCE), false, "эталона нет в system-части");
  assert.equal(systemText.includes("ЭТАЛОН-МАРКЕР-360"), false, "маркера эталона нет в system-части");
  assert.match(systemText, /экзаменатор/i, "инструкции экзаменатора остались в system");

  assert.equal(userText.includes(REFERENCE), true, "эталон пришёл в user-части");
  assert.match(userText, /ЭТАЛОН/, "эталон помечен в user-части");
  assert.equal(userText.includes(QUESTION), true, "вопрос в user-части");
  assert.equal(userText.includes(ANSWER), true, "ответ студента в user-части");

  // Журнал: успешный вызов с фичей oral_exam.
  const log = state.logs.find((entry) => entry.table === "ai_call_log");
  assert.ok(log);
  assert.equal(log.row.outcome, "ok");
  assert.equal(log.row.feature, "oral_exam");
});

test("/oral-evaluate без эталона: в user-части нет блока ЭТАЛОН, инструкция осталась в system", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(app, "oral-evaluate", oralBody({ reference: "" }), state.env);
  assert.equal(response.status, 200);
  assert.equal(state.aiCalls.length, 1);

  const messages = state.aiCalls[0].messages;
  const systemText = messages.find((message) => message.role === "system").content;
  const userText = messages.find((message) => message.role === "user").content;

  assert.match(systemText, /Эталона нет/, "system предупреждает об отсутствии эталона");
  assert.equal(userText.includes("ЭТАЛОН"), false, "в user-части нет пустого блока эталона");
  assert.equal(userText.includes(QUESTION), true);
  assert.equal(userText.includes(ANSWER), true);
});

test("всплеск запросов — 429 RATE_LIMIT без вызова модели (квота тут ни при чём)", async () => {
  const state = setup({ burstExhausted: true, burstPrefix: "ai:oral:" });
  const app = await compose();

  const response = await post(app, "oral-evaluate", oralBody(), state.env);
  assert.equal(response.status, 429);
  assert.equal((await response.json()).error.code, "RATE_LIMIT");
  assert.equal(state.aiCalls.length, 0);
  assert.equal(state.rateCalls.filter((call) => call.key.startsWith("ai:day:")).length, 0, "всплеск не тратит суточную квоту");
});

test("/oral-evaluate с исчерпанной квотой и чужим ключом дня (tutor_chat) не блокируется", async () => {
  const state = setup({ quotaFeature: "tutor_chat" });
  const app = await compose();

  const response = await post(app, "oral-evaluate", oralBody(), state.env);
  assert.equal(response.status, 200, "oral_exam не зависит от квоты tutor_chat");
  assert.equal(state.aiCalls.length, 1);
});
