/**
 * Контракт звонка с ИИ на воркере: распознавание реплики и потолки ожидания.
 *
 * Дополняет `transcribe.test.js` (там — лимиты, квота, 503 без ключа). Здесь то,
 * на чём звонок рвётся в реальной жизни и что раньше не было закрыто тестом:
 *   · провайдер ответил 200, но текста нет (тишина, шум, синус) → 422 NO_SPEECH
 *     русским текстом, а не пустая реплика, ушедшая в чат как вопрос;
 *   · у запроса к Groq есть дедлайн, и он короче клиентского (воркер обязан
 *     отказать первым, иначе студент видит обрыв транспорта вместо причины);
 *   · ни одно сообщение об отказе не уходит техническим английским.
 *
 * Поднимается настоящий Hono-роутер `src/routes/ai/transcribe.ts`; подменены
 * ровно края: `requireAuth`, `lib/supabase`, `lib/redis`, глобальный `fetch`.
 *
 * Run: cd workers/api && node --test test/call-transcribe.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";

import { Hono } from "hono";

const USER = { id: "22222222-2222-4222-8222-222222222222", email: "call@example.test" };

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_CALL__;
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
export function createServiceClient() { return globalThis.__MBH_CALL__.db; }
export function createUserClient() { return globalThis.__MBH_CALL__.db; }
export function isConfigured() { return true; }
export async function verifyBearerUser() { return null; }
`;

const REDIS_STUB = `
export function getRedis() { return null; }
export async function rateLimit() { return { allowed: true, remaining: 100 }; }
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch { /* штатный резолвер */ }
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
    app.route("/api/v1/ai", transcribe);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

function setup(overrides = {}) {
  const state = {
    user: USER,
    env: { GROQ_API_KEY: "test-groq-key" },
    logs: [],
    groqRequests: [],
    providerText: "что такое ЦНС",
    providerStatus: 200,
    ...overrides,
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
      return new Response("provider raw failure: secret upstream body", { status: state.providerStatus });
    }
    return new Response(JSON.stringify({ text: state.providerText }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  globalThis.__MBH_CALL__ = state;
  return state;
}

const AUDIO = Buffer.from("fake-opus-bytes").toString("base64");
const body = (patch = {}) => ({ audio_base64: AUDIO, mime: "audio/webm;codecs=opus", duration_ms: 4200, ...patch });

function post(app, payload, env) {
  return app.request(
    "/api/v1/ai/transcribe",
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) },
    env,
  );
}

/** Русский текст отказа: кириллицы большинство, служебных английских слов нет. */
function assertRussianError(message) {
  const letters = String(message).match(/\p{L}/gu) || [];
  const cyr = letters.filter((ch) => /[а-яё]/i.test(ch)).length;
  assert.ok(letters.length > 0, "сообщение не пустое");
  assert.ok(cyr / letters.length > 0.5, `в отказе должна быть кириллица: «${message}»`);
  for (const word of ["provider", "upstream", "undefined", "Error", "fetch", "null"]) {
    assert.doesNotMatch(message, new RegExp(word, "i"), `в отказе не должно быть «${word}»: «${message}»`);
  }
}

test("провайдер ответил без текста (тишина/шум) — 422 NO_SPEECH русским", async () => {
  // Живой прогон: на 0,5 с синуса Whisper иногда отдаёт «Субтитры сделал …», но
  // на чистой тишине чаще пустую строку. Пустая строка не должна попадать в чат.
  const state = setup({ providerText: "" });
  const app = await compose();

  const response = await post(app, body(), state.env);
  assert.equal(response.status, 422);
  const payload = await response.json();
  assert.equal(payload.ok, false);
  assert.equal(payload.error.code, "NO_SPEECH");
  assert.match(payload.error.message, /Речь не распознана/);
  assertRussianError(payload.error.message);
  // Пустая реплика — не успешный ход: в журнал уходит отказ, а не «ok».
  assert.ok(!state.logs.some((entry) => entry.row?.outcome === "ok"), "пустой текст не логируется как успех");
});

test("ответ провайдера обрезается по краям, но остаётся дословным", async () => {
  const state = setup({ providerText: "  Что такое ЦНС?  " });
  const app = await compose();

  const response = await post(app, body(), state.env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.text, "Что такое ЦНС?");
});

test("у запроса к Groq есть дедлайн, и он короче клиентского", async () => {
  const state = setup();
  const app = await compose();

  await post(app, body(), state.env);
  assert.equal(state.groqRequests.length, 1);
  const signal = state.groqRequests[0].init?.signal;
  assert.ok(signal instanceof AbortSignal, "без signal запрос к Groq может висеть до лимита платформы");

  // Клиент в звонке ждёт распознавание 40 с (voiceChat.ts). Воркер обязан
  // отказать раньше — иначе студент получит обрыв транспорта без причины.
  const routeSource = await readFile(new URL("../src/routes/ai/transcribe.ts", import.meta.url), "utf8");
  const workerLimit = Number(/const TRANSCRIBE_TIMEOUT_MS = ([\d_]+)/.exec(routeSource)?.[1]?.replace(/_/g, ""));
  assert.ok(Number.isFinite(workerLimit) && workerLimit > 0, "в маршруте объявлен таймаут провайдера");
  assert.ok(
    /timeoutMs: TRANSCRIBE_TIMEOUT_MS/.test(routeSource),
    "таймаут звонка передаётся в transcribeAudio",
  );

  const clientSource = await readFile(
    new URL("../../../src/components/tutor/call/engine/voiceChat.ts", import.meta.url),
    "utf8",
  );
  const clientLimit = Number(/AUDIO_TRANSCRIBE_TIMEOUT_MS = ([\d_]+)/.exec(clientSource)?.[1]?.replace(/_/g, ""));
  assert.ok(Number.isFinite(clientLimit), "клиентский потолок распознавания читается из voiceChat.ts");
  assert.ok(workerLimit < clientLimit, `воркер (${workerLimit} мс) должен отвечать раньше клиента (${clientLimit} мс)`);
});

test("отказ провайдера — 502 и только русский текст, без тела upstream", async () => {
  const state = setup({ providerStatus: 500 });
  const app = await compose();

  const response = await post(app, body(), state.env);
  assert.equal(response.status, 502);
  const payload = await response.json();
  assert.equal(payload.error.code, "TRANSCRIBE_FAILED");
  assertRussianError(payload.error.message);
  assert.doesNotMatch(JSON.stringify(payload), /provider raw failure|secret upstream body/);
});

test("все отказы валидации — русским текстом", async () => {
  const cases = [
    { payload: body({ audio_base64: "" }), code: 400, tag: "Пустое аудио" },
    { payload: body({ audio_base64: "%%%noise%%%" }), code: 400, tag: "Аудио повреждено" },
    { payload: body({ duration_ms: 0 }), code: 400, tag: "длительность" },
    { payload: body({ mime: "image/png" }), code: 400, tag: "только аудио" },
  ];
  const app = await compose();
  for (const item of cases) {
    const state = setup();
    const response = await post(app, item.payload, state.env);
    assert.equal(response.status, item.code, `${item.tag}: код`);
    const payload = await response.json();
    assertRussianError(payload.error.message);
    assert.match(payload.error.message, new RegExp(item.tag, "i"), `${item.tag}: текст подсказывает, что делать`);
    assert.equal(state.groqRequests.length, 0, `${item.tag}: провайдер не зовётся`);
  }
});

test("ответ звонка — конверт {ok,data,requestId}, без провайдера и модели", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(app, body(), state.env);
  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.equal(typeof payload.requestId, "string");
  assert.ok(payload.requestId.length > 0, "requestId нужен для разбора жалобы студента");
  assert.deepEqual(Object.keys(payload.data), ["text"]);
});
