/**
 * P-189 / pack-126: `geminiGenerate` должен ходить через Vercel-прокси
 * (`GEMINI_VERCEL_PROXY_URL` + `GEMINI_VERCEL_PROXY_SECRET`), когда пара
 * настроена, и в Google напрямую — когда её нет.
 *
 * Контракт прокси (`src/app/api/ai/gemini/route.ts`, тот же, что у
 * `tools/ai/check_providers.mjs` → `geminiProbe`): POST на сам URL прокси,
 * `Authorization: Bearer <secret>`, body `{ model, temperature, max_tokens,
 * messages }`, ответ `{ text }`. Google-ключ (`x-goog-api-key`) через прокси
 * не отправляется вовсе — его держит Vercel.
 *
 * Run: node --test test/gemini-proxy.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Резолвер без расширений (`./fetch-with-timeout`) — тот же `.ts`-хак, что и в
// остальных тестах воркера (см. test/ai-vision-fallback.test.js).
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
});

const { geminiGenerate, geminiProxyBase, geminiProxyReady } = await import("../src/lib/gemini.ts");

const realFetch = globalThis.fetch;
test.after(() => {
  globalThis.fetch = realFetch;
  hooks.deregister();
});

/** Подменяем глобальный fetch и запоминаем, что было отправлено. */
function stubFetch(reply) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return typeof reply === "function" ? reply(calls.length) : reply;
  };
  return calls;
}

function geminiText(text) {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function proxyText(text) {
  return new Response(JSON.stringify({ text }), { status: 200, headers: { "content-type": "application/json" } });
}

test("с прокси: URL прокси + Bearer-секрет, Google-ключ не уходит наружу", async () => {
  const calls = stubFetch(() => proxyText("через прокси"));
  const result = await geminiGenerate({
    key: "google-key-must-not-leak",
    env: {
      GEMINI_API_KEY: "google-key-must-not-leak",
      GEMINI_VERCEL_PROXY_URL: "https://medbiohim.vercel.app/api/ai/gemini///",
      GEMINI_VERCEL_PROXY_SECRET: "proxy-secret",
    },
    models: ["gemini-3.5-flash-lite"],
    parts: [{ text: "2+2?" }],
    system: "считай",
    maxTokens: 32,
    timeoutMs: 4000,
  });

  assert.equal(result.text, "через прокси");
  assert.equal(result.error, "");
  assert.equal(calls.length, 1);
  const { url, init } = calls[0];
  assert.equal(url, "https://medbiohim.vercel.app/api/ai/gemini", "лишние слэши снимаются, это база прокси, не Google");
  const headers = init.headers;
  assert.equal(headers.authorization, "Bearer proxy-secret", "авторизация — общий секрет прокси");
  assert.equal(headers["x-goog-api-key"], undefined, "Google-ключ через прокси не отправляется");
  const body = JSON.parse(init.body);
  assert.equal(body.model, "gemini-3.5-flash-lite");
  assert.equal(body.max_tokens, 32);
  assert.equal(body.messages[0].role, "system", "system уходит системным сообщением");
  assert.deepEqual(body.messages[1].content, [{ type: "text", text: "2+2?" }]);
});

test("с прокси: картинка уходит форматом прокси (image_url + data:), ответ парсится из { text }", async () => {
  const calls = stubFetch(() => proxyText("распознано"));
  const result = await geminiGenerate({
    env: {
      GEMINI_VERCEL_PROXY_URL: "https://medbiohim.vercel.app/api/ai/gemini",
      GEMINI_VERCEL_PROXY_SECRET: "proxy-secret",
    },
    models: ["gemini-3.5-flash-lite"],
    parts: [{ inline_data: { mime_type: "image/png", data: "AAAA" } }, { text: "перепиши" }],
    maxTokens: 100,
    timeoutMs: 4000,
  });

  assert.equal(result.text, "распознано");
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual(body.messages[0].content, [
    { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } },
    { type: "text", text: "перепиши" },
  ]);
});

test("без env: прямой URL Google + x-goog-api-key", async () => {
  const calls = stubFetch(() => geminiText("напрямую"));
  const result = await geminiGenerate({
    key: "google-key",
    models: ["gemini-3.5-flash-lite"],
    parts: [{ text: "2+2?" }],
    maxTokens: 32,
    timeoutMs: 4000,
  });

  assert.equal(result.text, "напрямую");
  assert.equal(calls.length, 1);
  const { url, init } = calls[0];
  assert.match(url, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.5-flash-lite:generateContent$/);
  assert.equal(init.headers["x-goog-api-key"], "google-key");
  assert.equal(init.headers.authorization, undefined);
  const body = JSON.parse(init.body);
  assert.ok(Array.isArray(body.contents), "прямой путь держит Google-контракт generateContent");
});

test("env без прокси (только ключ): Google API, как раньше", async () => {
  const calls = stubFetch(() => geminiText("ок"));
  const result = await geminiGenerate({
    env: { GEMINI_API_KEY: "google-key" },
    models: ["gemini-3.5-flash-lite"],
    parts: [{ text: "2+2?" }],
    maxTokens: 32,
    timeoutMs: 4000,
  });

  assert.equal(result.text, "ок");
  assert.match(calls[0].url, /^https:\/\/generativelanguage\.googleapis\.com\//);
  assert.equal(calls[0].init.headers["x-goog-api-key"], "google-key");
});

test("битый URL прокси (набран не URL): безопасный фолбэк в Google API", async () => {
  const calls = stubFetch(() => geminiText("фолбэк"));
  const result = await geminiGenerate({
    env: {
      GEMINI_API_KEY: "google-key",
      GEMINI_VERCEL_PROXY_URL: "не-адрес",
      GEMINI_VERCEL_PROXY_SECRET: "proxy-secret",
    },
    models: ["gemini-3.5-flash-lite"],
    parts: [{ text: "2+2?" }],
    maxTokens: 32,
    timeoutMs: 4000,
  });

  assert.equal(result.text, "фолбэк");
  assert.match(calls[0].url, /^https:\/\/generativelanguage\.googleapis\.com\//, "битый URL считается отсутствием прокси");
});

test("пустой URL / URL без секрета / секрет без URL: прокси не используется, запрос идёт в Google", async () => {
  for (const env of [
    { GEMINI_API_KEY: "google-key", GEMINI_VERCEL_PROXY_URL: "   ", GEMINI_VERCEL_PROXY_SECRET: "proxy-secret" },
    { GEMINI_API_KEY: "google-key", GEMINI_VERCEL_PROXY_URL: "https://proxy.example/api/ai/gemini" },
    { GEMINI_API_KEY: "google-key", GEMINI_VERCEL_PROXY_SECRET: "proxy-secret" },
  ]) {
    const calls = stubFetch(() => geminiText("ок"));
    const result = await geminiGenerate({
      env,
      models: ["gemini-3.5-flash-lite"],
      parts: [{ text: "2+2?" }],
      maxTokens: 32,
      timeoutMs: 4000,
    });
    assert.equal(result.text, "ок", JSON.stringify(env));
    assert.match(calls[0].url, /^https:\/\/generativelanguage\.googleapis\.com\//, JSON.stringify(env));
    assert.equal(calls[0].init.headers.authorization, undefined);
    globalThis.fetch = realFetch;
  }
});

test("полностью пустое окружение: честный отказ без сетевого вызова", async () => {
  const calls = stubFetch(() => geminiText("не должно быть вызвано"));
  const result = await geminiGenerate({
    env: {},
    models: ["gemini-3.5-flash-lite"],
    parts: [{ text: "2+2?" }],
    maxTokens: 32,
    timeoutMs: 4000,
  });

  assert.equal(result.text, "");
  assert.match(result.error, /GEMINI_API_KEY/);
  assert.equal(calls.length, 0);
});

test("geminiProxyBase: триммит, снимает слэши, требует и URL, и секрет", () => {
  assert.deepEqual(geminiProxyBase({ GEMINI_VERCEL_PROXY_URL: " https://x.y/gemini/ ", GEMINI_VERCEL_PROXY_SECRET: " s " }), {
    base: "https://x.y/gemini",
    secret: "s",
  });
  assert.equal(geminiProxyBase({ GEMINI_VERCEL_PROXY_URL: "https://x.y/gemini" }), null);
  assert.equal(geminiProxyBase({ GEMINI_VERCEL_PROXY_SECRET: "s" }), null);
  assert.equal(geminiProxyBase({ GEMINI_VERCEL_PROXY_URL: "duck://x.y", GEMINI_VERCEL_PROXY_SECRET: "s" }), null);
  assert.equal(geminiProxyBase(), null);
});

test("geminiProxyBase: http:// отклонён (секрет не уходит открытым), кроме localhost", () => {
  const secret = { GEMINI_VERCEL_PROXY_URL: "http://medbiohim.vercel.app/api/ai/gemini", GEMINI_VERCEL_PROXY_SECRET: "s" };
  assert.equal(geminiProxyBase(secret), null, "http:// на внешнем хосте — не прокси");
  assert.equal(geminiProxyReady(secret), false);
  for (const local of [
    "http://localhost:3000/api/ai/gemini",
    "http://127.0.0.1:3000/api/ai/gemini",
    "http://[::1]:3000/api/ai/gemini",
  ]) {
    assert.deepEqual(
      geminiProxyBase({ GEMINI_VERCEL_PROXY_URL: local, GEMINI_VERCEL_PROXY_SECRET: "s" }),
      { base: local, secret: "s" },
      local,
    );
    assert.equal(geminiProxyReady({ GEMINI_VERCEL_PROXY_URL: local, GEMINI_VERCEL_PROXY_SECRET: "s" }), true, local);
  }
  assert.equal(
    geminiProxyReady({ GEMINI_VERCEL_PROXY_URL: "   https://x.y/gemini   ", GEMINI_VERCEL_PROXY_SECRET: "  s  " }),
    true,
  );
  assert.equal(
    geminiProxyReady({ GEMINI_VERCEL_PROXY_URL: "   ", GEMINI_VERCEL_PROXY_SECRET: "s" }),
    false,
    "строка из пробелов — не прокси",
  );
});

test("keyless-прокси: запрос уходит через прокси без GEMINI_API_KEY", async () => {
  const calls = stubFetch(() => proxyText("ключ только на Vercel"));
  const result = await geminiGenerate({
    env: {
      GEMINI_VERCEL_PROXY_URL: "https://medbiohim.vercel.app/api/ai/gemini",
      GEMINI_VERCEL_PROXY_SECRET: "proxy-secret",
    },
    models: ["gemini-3.5-flash-lite"],
    parts: [{ text: "2+2?" }],
    maxTokens: 32,
    timeoutMs: 4000,
  });
  assert.equal(result.text, "ключ только на Vercel");
  assert.equal(result.error, "");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://medbiohim.vercel.app/api/ai/gemini");
  assert.equal(calls[0].init.headers.authorization, "Bearer proxy-secret");
  assert.equal(calls[0].init.headers["x-goog-api-key"], undefined);
});

test("401/403 от прокси: ошибка называет прокси и секрет, а не только модель", async () => {
  stubFetch(() => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }));
  const result = await geminiGenerate({
    env: {
      GEMINI_VERCEL_PROXY_URL: "https://medbiohim.vercel.app/api/ai/gemini",
      GEMINI_VERCEL_PROXY_SECRET: "wrong-secret",
    },
    models: ["gemini-3.5-flash-lite", "gemini-3.6-flash"],
    parts: [{ text: "2+2?" }],
    maxTokens: 32,
    timeoutMs: 4000,
  });
  assert.equal(result.text, "");
  assert.match(result.error, /HTTP 401/);
  assert.match(result.error, /прокси/i);
  assert.match(result.error, /GEMINI_VERCEL_PROXY_SECRET/);
});

test("односторонний env: ошибка про неполную пару прокси, а не про отсутствие ключа", async () => {
  const calls = stubFetch(() => proxyText("не должно быть вызвано"));
  for (const env of [
    { GEMINI_VERCEL_PROXY_URL: "https://medbiohim.vercel.app/api/ai/gemini" },
    { GEMINI_VERCEL_PROXY_SECRET: "proxy-secret" },
    { GEMINI_VERCEL_PROXY_URL: "http://medbiohim.vercel.app/api/ai/gemini", GEMINI_VERCEL_PROXY_SECRET: "s" },
  ]) {
    const result = await geminiGenerate({
      env,
      models: ["gemini-3.5-flash-lite"],
      parts: [{ text: "2+2?" }],
      maxTokens: 32,
      timeoutMs: 4000,
    });
    assert.equal(result.text, "");
    assert.match(result.error, /прокси/i, JSON.stringify(env));
    assert.doesNotMatch(result.error, /нет GEMINI_API_KEY/, JSON.stringify(env));
  }
  assert.equal(calls.length, 0);
});
