/**
 * POST /ai/notes-from-file — суточная квота notes_file и честное усечение текста.
 *
 * Поднимается настоящий Hono-роутер `src/routes/ai/notes.ts`. Подменены ровно
 * края: `requireAuth` (фиктивный пользователь), `lib/supabase` (журнал ИИ в
 * памяти), `lib/redis` (квота и всплеск без сети) и `integrations/.../ai-chat.js`
 * (вместо модели — заданный ответ). `lib/ai-usage` и `helpers/providers.ts`
 * настоящие: проверяется, что квота расходуется ключом `notes_file`, а в модель
 * уходит не больше 12 000 символов на сообщение и это видно в ответе.
 *
 * Run: node --test test/ai-notes-file-quota.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";

import { Hono } from "hono";

const USER = {
  id: "33333333-3333-4333-8333-333333333333",
  email: "student@example.test",
};

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_NOTES__;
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
export function createServiceClient() { return globalThis.__MBH_NOTES__.db; }
export function createUserClient() { return globalThis.__MBH_NOTES__.db; }
export function isConfigured() { return true; }
export async function verifyBearerUser() { return null; }
`;

/**
 * Квота и всплеск без Redis. `quotaExhausted` имитирует исчерпанные 15
 * конспектов за сутки: отказывает только ключ `ai:day:notes_file:*`.
 */
const REDIS_STUB = `
export function getRedis() { return null; }
export async function rateLimit(env, key, limit, seconds) {
  const state = globalThis.__MBH_NOTES__;
  state.rateCalls.push({ key, limit, seconds });
  if (state.quotaExhausted && key.startsWith("ai:day:notes_file:")) {
    return { allowed: false, remaining: 0 };
  }
  if (state.burstExhausted && key.startsWith("ai:notes:")) {
    return { allowed: false, remaining: 0 };
  }
  return { allowed: true, remaining: limit };
}
`;

/** Модель не зовётся: фиксируем, что именно providers.ts отправил провайдеру. */
const AI_CHAT_STUB = `
export async function generateAiCompletion(env, messages) {
  const state = globalThis.__MBH_NOTES__;
  state.aiCalls.push({ messages: messages.map((message) => ({ role: message.role, content: message.content })) });
  return { content: "# Конспект\\n\\n- пункт", provider: "stub", model: "stub-model" };
}
`;

/**
 * Корпус RAG тьютора тянет JSON без import-атрибута (сборка Wrangler его
 * проглатывает, Node — нет). Конспекту он не нужен: заглушка пустого корпуса.
 */
const CNS_STUB = `
export function getCnsKnowledgeEntries() { return []; }
export default [];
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
    if (url.endsWith("/ai-chat.js")) return { format: "module", source: AI_CHAT_STUB, shortCircuit: true };
    if (url.endsWith("/knowledge/cns.js")) return { format: "module", source: CNS_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});

test.after(() => {
  hooks.deregister();
});

let appPromise = null;
async function compose() {
  if (!appPromise) {
    appPromise = (async () => {
      const { default: notes } = await import("../src/routes/ai/notes.ts");
      const app = new Hono();
      // Тот же путь, что в src/index.ts (v1.route("/ai", gatedModule("tutor", ai))).
      app.route("/api/v1/ai", notes);
      return app;
    })();
  }
  return appPromise;
}

/** Свежее состояние на каждый тест: журнал, счётчики, вызовы модели. */
function setup({ user = USER, quotaExhausted = false, burstExhausted = false } = {}) {
  const state = { user, logs: [], rateCalls: [], aiCalls: [], quotaExhausted, burstExhausted };
  state.env = {};
  state.db = {
    from(table) {
      return {
        insert: async (row) => {
          state.logs.push({ table, row });
          return { error: null };
        },
      };
    },
  };
  globalThis.__MBH_NOTES__ = state;
  return state;
}

const LONG_TEXT = "Медицина: митохондрия — органоид дыхания клетки. ".repeat(300) + "ХВОСТ-УНИКАЛЬНЫЙ-КОНЕЦ-ИСТОЧНИКА";
const SHORT_TEXT = "Короткий конспект по физиологии: митохондрия — органоид дыхания клетки. ".repeat(4)
  + "Короткий конспект по физиологии: митохондрия — органоид дыхания клетки.";
/** Заголовок, который notes.ts добавляет к тексту перед отправкой в модель. */
const SOURCE_LABEL = "Источник (text, notes.txt):\n\n";

function textBody(text, filename = "notes.txt") {
  return {
    content_base64: Buffer.from(text, "utf8").toString("base64"),
    mime: "text/plain",
    filename,
  };
}

function post(app, body, env) {
  return app.request(
    "/api/v1/ai/notes-from-file",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
    env,
  );
}

test("исходник: квота notes_file в не-аудио ветке, аудио-ветка не тронута", async () => {
  const route = await readFile(new URL("../src/routes/ai/notes.ts", import.meta.url), "utf8");
  assert.match(route, /aiDailyQuota\(c\.env, "notes_file", user\.id\)/);
  assert.match(route, /aiDailyQuota\(c\.env, "notes_audio", user\.id\)/);
  // AI-NOTES-LIMIT-CONST: своего литерала 12000 в notes.ts больше нет — предел
  // берётся из общей константы MODEL_MESSAGE_MAX_CHARS в helpers/providers.ts.
  assert.match(route, /const NOTES_MODEL_MESSAGE_MAX_CHARS = MODEL_MESSAGE_MAX_CHARS;/);
  assert.doesNotMatch(route, /const NOTES_MODEL_MESSAGE_MAX_CHARS\s*=\s*12_?000\b/);
  const providers = await readFile(new URL("../src/routes/ai/helpers/providers.ts", import.meta.url), "utf8");
  assert.match(providers, /export const MODEL_MESSAGE_MAX_CHARS = 12_000;/);
  assert.match(providers, /content: message\.content\.slice\(0, MODEL_MESSAGE_MAX_CHARS\)/);
});

test("исчерпанная квота notes_file — 429 AI_DAILY_LIMIT, модель не зовётся", async () => {
  const state = setup({ quotaExhausted: true });
  const app = await compose();

  const response = await post(app, textBody(SHORT_TEXT), state.env);
  assert.equal(response.status, 429);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "AI_DAILY_LIMIT");
  assert.match(body.error.message, /Дневной лимит/);
  assert.match(body.error.message, /конспектов из файлов/);
  assert.match(body.error.message, /15 в сутки/);

  assert.equal(state.aiCalls.length, 0, "квота проверяется до вызова модели");
  const quotaCall = state.rateCalls.find((call) => call.key.startsWith("ai:day:notes_file:"));
  assert.ok(quotaCall, "суточный ключ notes_file запрашивается в Redis");
  assert.equal(quotaCall.limit, 15);
  assert.match(quotaCall.key, new RegExp(`^ai:day:notes_file:${USER.id}:\\d{4}-\\d{2}-\\d{2}$`));

  const log = state.logs.find((entry) => entry.table === "ai_call_log");
  assert.ok(log, "отказ по квоте попадает в журнал");
  assert.equal(log.row.outcome, "rate_limited");
  assert.equal(log.row.feature, "notes_file");
  assert.equal(log.row.route, "POST /ai/notes-from-file");
});

test("текст длиннее 12 000 символов — truncated: true и source_chars > used_chars", async () => {
  assert.ok(LONG_TEXT.length > 12000);
  assert.equal(LONG_TEXT, LONG_TEXT.trim(), "текст без краевых пробелов");
  const state = setup();
  const app = await compose();

  const response = await post(app, textBody(LONG_TEXT), state.env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);

  const data = body.data;
  assert.equal(data.truncated, true);
  assert.equal(data.source_chars, LONG_TEXT.length, "source_chars — сколько пришло из файла");
  assert.ok(data.used_chars > 0, "в модель ушёл не пустой текст");
  assert.ok(data.used_chars < data.source_chars, "used_chars меньше source_chars");
  assert.equal(data.notes_markdown, "# Конспект\n\n- пункт", "прежние поля ответа на месте");
  assert.equal(data.provider, "stub");
  assert.equal(data.model, "stub-model");

  // В модель ушло не больше 12 000 символов на сообщение — и ровно столько,
  // сколько обещает used_chars (с учётом заголовка «Источник (...):»).
  assert.equal(state.aiCalls.length, 1);
  const sent = state.aiCalls[0].messages;
  for (const message of sent) {
    assert.ok(message.content.length <= 12000, `${message.role}: ${message.content.length} символов`);
  }
  const userMessage = sent.find((message) => message.role === "user");
  assert.match(userMessage.content, /^Источник \(text, notes\.txt\):/);
  assert.equal(data.used_chars, userMessage.content.length - SOURCE_LABEL.length);
  assert.equal(userMessage.content.includes("ХВОСТ-УНИКАЛЬНЫЙ-КОНЕЦ-ИСТОЧНИКА"), false, "хвост файла в модель не попал");
  assert.ok(userMessage.content.includes(LONG_TEXT.slice(0, 40)), "начало файла в модель попало");

  // В журнале — те же честные размеры.
  const log = state.logs.find((entry) => entry.table === "ai_call_log" && entry.row.outcome === "ok");
  assert.ok(log);
  assert.equal(log.row.feature, "notes_file");
  assert.equal(log.row.metadata.source_chars, LONG_TEXT.length);
  assert.equal(log.row.metadata.used_chars, data.used_chars);
  assert.equal(log.row.metadata.truncated, true);
});

test("короткий текст — truncated: false, в модель ушёл весь текст", async () => {
  assert.ok(SHORT_TEXT.length >= 200 && SHORT_TEXT.length < 12000);
  assert.equal(SHORT_TEXT, SHORT_TEXT.trim());
  const state = setup();
  const app = await compose();

  const response = await post(app, textBody(SHORT_TEXT), state.env);
  assert.equal(response.status, 200);
  const data = (await response.json()).data;

  assert.equal(data.truncated, false);
  assert.equal(data.source_chars, SHORT_TEXT.length);
  assert.equal(data.used_chars, SHORT_TEXT.length);

  assert.equal(state.aiCalls.length, 1);
  const userMessage = state.aiCalls[0].messages.find((message) => message.role === "user");
  assert.equal(userMessage.content, SOURCE_LABEL + SHORT_TEXT);

  const log = state.logs.find((entry) => entry.table === "ai_call_log" && entry.row.outcome === "ok");
  assert.equal(log.row.metadata.truncated, false);
  assert.equal(log.row.metadata.used_chars, SHORT_TEXT.length);
});

test("неподдерживаемый тип файла — 422 и квота notes_file не расходуется", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(
    app,
    { content_base64: Buffer.from("текст ".repeat(100), "utf8").toString("base64"), mime: "application/msword", filename: "lecture.doc" },
    state.env,
  );
  assert.equal(response.status, 422);
  assert.equal((await response.json()).error.code, "UNSUPPORTED_TYPE");
  assert.equal(state.rateCalls.filter((call) => call.key.startsWith("ai:day:notes_file:")).length, 0);
  assert.equal(state.aiCalls.length, 0);
});

test("всплеск запросов — 429 RATE_LIMIT без вызова модели и без квоты", async () => {
  const state = setup({ burstExhausted: true });
  const app = await compose();

  const response = await post(app, textBody(SHORT_TEXT), state.env);
  assert.equal(response.status, 429);
  assert.equal((await response.json()).error.code, "RATE_LIMIT");
  assert.equal(state.rateCalls.filter((call) => call.key.startsWith("ai:day:")).length, 0);
  assert.equal(state.aiCalls.length, 0);
});
