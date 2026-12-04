/**
 * POST /ai/transcribe — короткая реплика звонка с телефона.
 *
 * Поднимается настоящий Hono-роутер `src/routes/ai/transcribe.ts`. Подменены
 * ровно четыре края: `requireAuth` (фиктивный пользователь), `lib/supabase`
 * (фейковый журнал в памяти), `lib/redis` (квота и всплеск без сети) и
 * глобальный `fetch` (вместо Groq отвечает заглушка). Поэтому проверяется
 * поведение — лимиты, квота, 503 без ключа, — а не текст исходника.
 *
 * Run: node --test test/transcribe.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";

import { Hono } from "hono";

const USER = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "student@example.test",
};

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_TRANSCRIBE__;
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
export function createServiceClient() { return globalThis.__MBH_TRANSCRIBE__.db; }
export function createUserClient() { return globalThis.__MBH_TRANSCRIBE__.db; }
export function isConfigured() { return true; }
export async function verifyBearerUser() { return null; }
`;

/**
 * Квота и всплеск без Redis. `quotaExhausted` имитирует 201-ю реплику за сутки:
 * именно ключ `ai:day:voice_turn:*` отказывает, всплеск-лимит остаётся живым.
 */
const REDIS_STUB = `
export function getRedis() { return null; }
export async function rateLimit(env, key, limit, seconds) {
  const state = globalThis.__MBH_TRANSCRIBE__;
  state.rateCalls.push({ key, limit, seconds });
  if (state.quotaExhausted && key.startsWith("ai:day:voice_turn:")) {
    return { allowed: false, remaining: 0 };
  }
  return { allowed: true, remaining: limit };
}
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

const realFetch = globalThis.fetch;

test.after(() => {
  hooks.deregister();
  globalThis.fetch = realFetch;
});

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: transcribe } = await import("../src/routes/ai/transcribe.ts");
    const app = new Hono();
    // Тот же путь, что в src/index.ts (v1.route("/ai", ...)).
    app.route("/api/v1/ai", transcribe);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

/** Свежее состояние на каждый тест: журнал, счётчики, ответ Groq. */
function setup({ user = USER, env = { GROQ_API_KEY: "test-groq-key" }, ...rest } = {}) {
  const state = {
    user,
    env,
    logs: [],
    rateCalls: [],
    groqRequests: [],
    quotaExhausted: false,
    providerText: "что такое ЦНС",
    providerStatus: 200,
    ...rest,
  };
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
  globalThis.fetch = async (url, init) => {
    state.groqRequests.push({ url: String(url), init });
    if (state.providerStatus !== 200) {
      return new Response("provider raw failure", { status: state.providerStatus });
    }
    return new Response(JSON.stringify({ text: state.providerText }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  globalThis.__MBH_TRANSCRIBE__ = state;
  return state;
}

const AUDIO = Buffer.from("fake-opus-bytes").toString("base64");

function post(app, body, env) {
  return app.request(
    "/api/v1/ai/transcribe",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
    env,
  );
}

const goodBody = () => ({ audio_base64: AUDIO, mime: "audio/webm;codecs=opus", duration_ms: 4200 });

test("маршрут смонтирован на /api/v1/ai/transcribe и закрыт requireAuth", async () => {
  const barrel = await readFile(new URL("../src/routes/ai.ts", import.meta.url), "utf8");
  assert.match(barrel, /import transcribe from "\.\/ai\/transcribe"/);
  assert.match(barrel, /ai\.route\("\/", transcribe\)/);

  const index = await readFile(new URL("../src/index.ts", import.meta.url), "utf8");
  assert.match(index, /v1\.route\("\/ai", gatedModule\("tutor", ai\)\)/);

  const route = await readFile(new URL("../src/routes/ai/transcribe.ts", import.meta.url), "utf8");
  assert.match(route, /ai\.post\("\/transcribe", requireAuth, async \(c\) => \{/);
  // Файл никуда не сохраняется: нет ни storage, ни вставок в БД с аудио.
  assert.doesNotMatch(route, /bucket\.put\(|storage\.|\.storage\b/);
});

test("без токена — 401 и провайдер не зовётся", async () => {
  const state = setup({ user: null });
  const app = await compose();

  const response = await post(app, goodBody(), state.env);
  assert.equal(response.status, 401);
  assert.equal(state.groqRequests.length, 0);
});

test("пустое аудио — 400 русским текстом", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(app, { audio_base64: "", mime: "audio/webm", duration_ms: 4200 }, state.env);
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.error.code, "VALIDATION");
  assert.match(body.error.message, /Пустое аудио/);
  assert.equal(state.groqRequests.length, 0);
  assert.equal(state.rateCalls.filter((call) => call.key.startsWith("ai:day:")).length, 0, "квота не тратится на пустышку");
});

test("аудио больше 1,5 МБ — 400 с подсказкой говорить короче", async () => {
  const state = setup();
  const app = await compose();

  const huge = "A".repeat(1_500_001);
  const response = await post(app, { audio_base64: huge, mime: "audio/webm", duration_ms: 4200 }, state.env);
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.error.code, "PAYLOAD_TOO_LARGE");
  assert.match(body.error.message, /1,5 МБ/);
  assert.equal(state.groqRequests.length, 0);
});

test("реплика длиннее 30 секунд — 400 и без вызова Groq", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(app, { ...goodBody(), duration_ms: 30_001 }, state.env);
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.error.code, "DURATION_TOO_LONG");
  assert.match(body.error.message, /длиннее 30 секунд/);
  assert.equal(state.groqRequests.length, 0);
});

test("реплика распознаётся: 200 и только текст, без служебных полей", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(app, goodBody(), state.env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.text, "что такое ЦНС");
  assert.deepEqual(Object.keys(body.data), ["text"], "клиенту не отдаются провайдер и модель");

  // Groq получил файл, модель Whisper и русский язык — и ничего не сохранилось.
  assert.equal(state.groqRequests.length, 1);
  assert.match(state.groqRequests[0].url, /api\.groq\.com\/openai\/v1\/audio\/transcriptions/);
  const form = state.groqRequests[0].init.body;
  assert.equal(form.get("model"), "whisper-large-v3");
  assert.equal(form.get("language"), "ru");
  assert.match(String(form.get("file").name), /\.webm$/);

  // В журнал уходит факт вызова, а не сама запись.
  assert.deepEqual(state.logs.map((entry) => entry.table), ["ai_call_log"]);
  assert.equal(state.logs[0].row.feature, "voice_turn");
  assert.equal(state.logs[0].row.outcome, "ok");
  assert.equal(state.logs[0].row.provider, "groq");
  assert.equal(JSON.stringify(state.logs[0].row).includes(AUDIO), false, "аудио в журнал не попадает");
});

test("data URL вместо чистого base64 тоже принимается", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(
    app,
    { audio_base64: `data:audio/webm;base64,${AUDIO}`, mime: "audio/webm", duration_ms: 3000 },
    state.env,
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.text, "что такое ЦНС");
});

test("квота voice_turn исчерпана — 429 с русским сообщением", async () => {
  const state = setup({ quotaExhausted: true });
  const app = await compose();

  const response = await post(app, goodBody(), state.env);
  assert.equal(response.status, 429);
  const body = await response.json();
  assert.equal(body.error.code, "AI_DAILY_LIMIT");
  assert.match(body.error.message, /Дневной лимит голосовых реплик исчерпан \(200 в сутки\)/);
  assert.equal(state.groqRequests.length, 0, "без квоты Groq не зовётся");
  // Отказ виден в журнале как rate_limited.
  assert.equal(state.logs[0].row.outcome, "rate_limited");
  assert.equal(state.logs[0].row.feature, "voice_turn");
});

test("без GROQ_API_KEY — 503 «Распознавание речи не настроено», а не 500", async () => {
  const state = setup({ env: {} });
  const app = await compose();

  const response = await post(app, goodBody(), state.env);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error.code, "TRANSCRIBE_NOT_CONFIGURED");
  assert.match(body.error.message, /Распознавание речи не настроено/);
  assert.equal(state.groqRequests.length, 0);
});

test("сырая ошибка провайдера не утекает клиенту", async () => {
  const state = setup({ providerStatus: 500 });
  const app = await compose();

  const response = await post(app, goodBody(), state.env);
  assert.equal(response.status, 502);
  const body = await response.json();
  assert.equal(body.error.code, "TRANSCRIBE_FAILED");
  assert.match(body.error.message, /Не удалось распознать реплику/);
  assert.doesNotMatch(JSON.stringify(body), /provider raw failure/);
});
