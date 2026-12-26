/**
 * Vision/OCR и ИИ-проверка ответов: снятая модель не должна превращаться в
 * молчаливый таймаут.
 *
 * Живой замер (декабрь 2026): `gemini-2.0-flash` и `gemini-2.5-flash` отдают
 * 404 «no longer available to new users», а `OPENROUTER_VISION_MODEL` из
 * примера в каталоге OpenRouter отсутствует. Поэтому проверяем поведение, а не
 * текст исходника: подменяем глобальный fetch и смотрим, какие модели
 * запрашиваются и что видит студент при отказе.
 *
 * Run: node --test test/ai-vision-fallback.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Роуты воркера импортируются без расширений (`../../../lib/response`), поэтому
// резолвер получает тот же `.ts`-хак, что и в остальных тестах воркера.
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

const {
  GEMINI_VISION_DEFAULT_MODEL,
  extractImageText,
  geminiVisionModels,
} = await import("../src/routes/ai/helpers/media.ts");
const { GEMINI_DEFAULT_MODEL, geminiModels } = await import("../src/lib/gemini.ts");
const { aiCompareAnswer, aiGradingEnabled } = await import("../src/routes/diagnosticum/ai-grade.ts");

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const realFetch = globalThis.fetch;
test.after(() => {
  globalThis.fetch = realFetch;
  hooks.deregister();
});

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function geminiText(text) {
  return { candidates: [{ content: { parts: [{ text }] } }] };
}

test("живые фолбэки Gemini идут после настроенной модели, без дублей", () => {
  const models = geminiVisionModels({ GEMINI_VISION_MODEL: "gemini-2.5-flash" });
  assert.equal(models[0], "gemini-2.5-flash", "сначала пробуем настроенную модель");
  assert.ok(models.includes(GEMINI_VISION_DEFAULT_MODEL));
  assert.equal(new Set(models).size, models.length);
  // Без env первым идёт живой дефолт, а не снятая модель.
  assert.equal(geminiVisionModels({})[0], GEMINI_VISION_DEFAULT_MODEL);
  assert.equal(GEMINI_VISION_DEFAULT_MODEL, "gemini-3.5-flash-lite");
  // Тот же принцип у текстовой проверки ответов.
  assert.equal(geminiModels("")[0], GEMINI_DEFAULT_MODEL);
  assert.equal(geminiModels("gemini-2.0-flash")[1], GEMINI_DEFAULT_MODEL);
});

test("снятая модель Gemini не блокирует фото: распознаёт следующая живая", async () => {
  const requested = [];
  globalThis.fetch = async (url) => {
    const parsed = new URL(String(url));
    const model = decodeURIComponent(parsed.pathname.split("/models/")[1].replace(":generateContent", ""));
    requested.push(model);
    if (model !== "gemini-3.6-flash") return jsonResponse({ error: { message: "no longer available" } }, 404);
    return jsonResponse(geminiText("Митохондрия — органелла синтеза АТФ."));
  };
  const result = await extractImageText(
    { AI_BACKEND_REGION: "us", GEMINI_API_KEY: "test-key", GEMINI_VISION_MODEL: "gemini-2.0-flash" },
    PNG,
    "image/png",
  );
  assert.equal(result.code, "");
  assert.match(result.text, /Митохондрия/);
  assert.deepEqual(requested, ["gemini-2.0-flash", GEMINI_VISION_DEFAULT_MODEL, "gemini-3.6-flash"]);
});

test("когда все модели Gemini сняты, ошибка называет модель и env, а не молчит", async () => {
  const requested = [];
  globalThis.fetch = async (url) => {
    requested.push(new URL(String(url)).pathname);
    return jsonResponse({ error: { message: "no longer available" } }, 404);
  };
  const result = await extractImageText(
    { AI_BACKEND_REGION: "us", GEMINI_API_KEY: "test-key", GEMINI_VISION_MODEL: "gemini-2.5-flash" },
    PNG,
    "image/png",
  );
  assert.equal(result.text, "");
  assert.equal(result.code, "VISION_FAILED", "это не «не настроено», а честный отказ провайдера");
  assert.match(result.message, /gemini-2\.5-flash/);
  assert.match(result.message, /HTTP 404/);
  assert.match(result.message, /GEMINI_VISION_MODEL/);
  assert.match(result.message, /gemini-3\.5-flash-lite/);
  assert.equal(requested.length, 4, "проверяются настроенная модель и три живых фолбэка");
});

test("Gemini идёт первым, OpenRouter — необязательный фолбэк; 402 даёт студенту нейтральный текст", async () => {
  const hosts = [];
  const logs = [];
  const realError = console.error;
  console.error = (...args) => { logs.push(args.map((arg) => String(arg)).join(" ")); };
  try {
    globalThis.fetch = async (url) => {
      const parsed = new URL(String(url));
      hosts.push(parsed.hostname);
      if (parsed.hostname === "generativelanguage.googleapis.com") return jsonResponse({ error: {} }, 404);
      return jsonResponse({ error: { message: "Insufficient credits" } }, 402);
    };
    const result = await extractImageText(
      {
        AI_BACKEND_REGION: "us",
        GEMINI_API_KEY: "test-key",
        OPENROUTER_API_KEY: "test-openrouter-key",
        OPENROUTER_VISION_MODEL: "google/gemini-2.5-flash",
      },
      PNG,
      "image/png",
    );
    assert.equal(hosts[0], "generativelanguage.googleapis.com", "фото должен читать Gemini");
    assert.ok(hosts.includes("openrouter.ai"));
    assert.equal(result.code, "VISION_FAILED");
    assert.match(result.message, /Распознавание изображения временно недоступно/);
    assert.doesNotMatch(result.message, /OpenRouter/i);
    assert.doesNotMatch(result.message, /402/);
    assert.doesNotMatch(result.message, /нет средств/);
    assert.doesNotMatch(result.message, /пополн/i);
    assert.ok(
      logs.some((line) => /\[ai:notes-openrouter\]/.test(line) && /402/.test(line) && /нет средств/.test(line)),
      "техническая причина 402 остаётся в логе: " + logs.join(" | "),
    );
  } finally {
    console.error = realError;
  }
});

test("без ключей фото честно «не настроено», без выдуманных причин", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return jsonResponse({}, 500); };
  const result = await extractImageText({ AI_BACKEND_REGION: "us" }, PNG, "image/png");
  assert.equal(result.code, "VISION_NOT_CONFIGURED");
  assert.match(result.message, /не настроено/);
  assert.equal(calls, 0, "без ключей в сеть не ходим");
});

test("проверка ответа переживает снятую модель Gemini", async () => {
  const requested = [];
  globalThis.fetch = async (url) => {
    const model = decodeURIComponent(new URL(String(url)).pathname.split("/models/")[1].replace(":generateContent", ""));
    requested.push(model);
    if (model !== GEMINI_DEFAULT_MODEL) return jsonResponse({ error: {} }, 404);
    return jsonResponse(geminiText("ДА"));
  };
  const result = await aiCompareAnswer({
    answer: "митоз",
    targets: ["Митоз"],
    prompt: "Назовите процесс деления соматической клетки",
    env: { AI_BACKEND_REGION: "us", GEMINI_API_KEY: "test-key", GEMINI_MODEL: "gemini-2.0-flash" },
  });
  assert.equal(result.grade?.verdict, "correct");
  assert.deepEqual(requested, ["gemini-2.0-flash", GEMINI_DEFAULT_MODEL]);
});

test("если все модели Gemini сняты, debug называет причину по-русски", async () => {
  globalThis.fetch = async () => jsonResponse({ error: {} }, 404);
  const result = await aiCompareAnswer({
    answer: "митоз",
    targets: ["Митоз"],
    prompt: "Назовите процесс",
    env: { AI_BACKEND_REGION: "us", GEMINI_API_KEY: "test-key", GEMINI_MODEL: "gemini-2.0-flash" },
  });
  assert.equal(result.grade, null);
  assert.equal(result.debug.provider, "gemini");
  assert.match(result.debug.error, /gemini-2\.0-flash/);
  assert.match(result.debug.error, /HTTP 404/);
  assert.match(result.debug.error, /GEMINI_MODEL/);
});

const PROXY_ENV = {
  GEMINI_VERCEL_PROXY_URL: "https://medbiohim.vercel.app/api/ai/gemini",
  GEMINI_VERCEL_PROXY_SECRET: "proxy-secret",
};

test("keyless-прокси включает Gemini Vision в RU: ключ воркеру не нужен", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return jsonResponse({ text: "Распознано через прокси" });
  };
  const result = await extractImageText({ AI_BACKEND_REGION: "ru", ...PROXY_ENV }, PNG, "image/png");
  assert.equal(result.code, "");
  assert.match(result.text, /через прокси/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, PROXY_ENV.GEMINI_VERCEL_PROXY_URL);
  assert.equal(calls[0].init.headers.authorization, "Bearer proxy-secret");
  assert.equal(calls[0].init.headers["x-goog-api-key"], undefined);
  assert.equal(JSON.parse(calls[0].init.body).max_tokens, 8000, "Vision просит 8000 токенов, прокси обязан их принять");
});

test("пробельный / http-прокси в RU не считается готовым: Gemini Vision не вызывается", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return jsonResponse({}, 500); };
  for (const env of [
    { AI_BACKEND_REGION: "ru", GEMINI_VERCEL_PROXY_URL: "   ", GEMINI_VERCEL_PROXY_SECRET: "proxy-secret" },
    { AI_BACKEND_REGION: "ru", GEMINI_VERCEL_PROXY_URL: "http://medbiohim.vercel.app/api/ai/gemini", GEMINI_VERCEL_PROXY_SECRET: "proxy-secret" },
    { AI_BACKEND_REGION: "ru", GEMINI_VERCEL_PROXY_URL: "https://medbiohim.vercel.app/api/ai/gemini" },
  ]) {
    const result = await extractImageText(env, PNG, "image/png");
    assert.equal(result.code, "VISION_NOT_CONFIGURED", JSON.stringify(env));
    assert.equal(calls, 0, JSON.stringify(env));
  }
});

test("keyless-прокси включает ИИ-проверку ответа (aiGradingEnabled) и зовёт прокси", async () => {
  assert.equal(aiGradingEnabled({ ...PROXY_ENV }), true, "пара прокси — это настроенный Gemini");
  assert.equal(
    aiGradingEnabled({ GEMINI_VERCEL_PROXY_URL: "   ", GEMINI_VERCEL_PROXY_SECRET: "proxy-secret" }),
    false,
    "пробельный URL — не прокси",
  );
  assert.equal(
    aiGradingEnabled({ GEMINI_VERCEL_PROXY_URL: "http://medbiohim.vercel.app/api/ai/gemini", GEMINI_VERCEL_PROXY_SECRET: "s" }),
    false,
    "http:// — не прокси",
  );

  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return jsonResponse({ text: "ДА" });
  };
  const result = await aiCompareAnswer({
    answer: "митоз",
    targets: ["Митоз"],
    prompt: "Назовите процесс",
    env: { AI_BACKEND_REGION: "ru", ...PROXY_ENV },
  });
  assert.equal(result.grade?.verdict, "correct");
  assert.equal(result.debug.provider, "gemini");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, PROXY_ENV.GEMINI_VERCEL_PROXY_URL);
  assert.equal(JSON.parse(calls[0].init.body).max_tokens, 32, "проверка ответа просит 32 токена");
});

test("RU-гейт ИИ-проверки смотрит на пару прокси: URL без секрета не выпускает прямой вызов с ключом", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return jsonResponse(geminiText("ДА")); };
  const result = await aiCompareAnswer({
    answer: "митоз",
    targets: ["Митоз"],
    prompt: "Назовите процесс",
    env: {
      AI_BACKEND_REGION: "ru",
      GEMINI_API_KEY: "google-key",
      GEMINI_VERCEL_PROXY_URL: "https://medbiohim.vercel.app/api/ai/gemini",
    },
  });
  assert.equal(result.grade, null);
  assert.notEqual(result.debug.provider, "gemini");
  assert.equal(calls, 0, "в RU без готовой пары прокси напрямую к Google не ходим");
});
