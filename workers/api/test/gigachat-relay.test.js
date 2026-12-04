import test from "node:test";
import assert from "node:assert/strict";

import { GigaChatError, gigachatComplete, gigachatTransport } from "../src/lib/gigachat.ts";

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const MESSAGES = [{ role: "user", content: "Конспект к пятнице" }];

test("GigaChat relay first: oauth и chat идут на прокси с общим секретом", async () => {
  const calls = [];
  const fetcher = async (url, init = {}) => {
    calls.push({ url: String(url), headers: init.headers || {}, body: init.body });
    if (String(url).endsWith("/oauth")) {
      return json({ access_token: "relay-token", expires_at: Date.now() + 25 * 60_000 });
    }
    if (String(url).endsWith("/chat/completions")) {
      return json({ model: "GigaChat", choices: [{ message: { content: "ok" } }] });
    }
    throw new Error("unexpected url: " + url);
  };

  const env = {
    GIGACHAT_FALLBACK_BASE_URL: "https://relay.example/gigachat",
    GIGACHAT_RELAY_SECRET: "relay-secret-value",
    GIGACHAT_CREDENTIALS: "relay-credentials",
  };
  assert.equal(gigachatTransport(env), "relay");

  const result = await gigachatComplete(env, MESSAGES, { fetcher });
  assert.equal(result.content, "ok");
  assert.equal(result.provider, "gigachat");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://relay.example/gigachat/oauth");
  assert.equal(calls[0].headers.authorization, "Basic relay-credentials");
  assert.equal(calls[0].headers["x-relay-secret"], "relay-secret-value");
  assert.equal(calls[0].headers["x-medbiohim-internal"], "relay-secret-value");
  assert.equal(calls[1].url, "https://relay.example/gigachat/chat/completions");
  assert.equal(calls[1].headers.authorization, "Bearer relay-token");
  assert.equal(calls[1].headers["x-relay-secret"], "relay-secret-value");
  assert.ok(!calls.some((call) => call.url.includes("sberbank")), "direct Sber must not be called");
});

test("relay 503 даёт понятную русскую ошибку без утечки секрета", async () => {
  const secret = "do-not-leak-this-secret";
  const fetcher = async () => json({
    ok: false,
    error: { code: "RELAY_NOT_CONFIGURED", message: "GIGACHAT_RELAY_SECRET не задан на прокси" },
  }, 503);

  const env = {
    GIGACHAT_FALLBACK_BASE_URL: "https://relay.example",
    GIGACHAT_RELAY_SECRET: secret,
    GIGACHAT_CREDENTIALS: "relay-503-credentials",
  };

  await assert.rejects(
    () => gigachatComplete(env, MESSAGES, { fetcher }),
    (error) => {
      assert.ok(error instanceof GigaChatError);
      assert.equal(error.code, "NOT_CONFIGURED");
      assert.match(error.message, /Прокси GigaChat не настроен/);
      assert.ok(!error.message.includes(secret), "secret must not leak into the error");
      return true;
    },
  );
});

test("502 GIGACHAT_TLS от релея объясняет CA НУЦ по-русски и не раскрывает секрет", async () => {
  const secret = "tls-secret-value";
  const fetcher = async () => json({
    ok: false,
    error: { code: "GIGACHAT_TLS", message: "self-signed certificate in certificate chain" },
  }, 502);

  const env = {
    GIGACHAT_FALLBACK_BASE_URL: "https://relay.example",
    GIGACHAT_RELAY_SECRET: secret,
    GIGACHAT_CREDENTIALS: "relay-tls-credentials",
  };

  await assert.rejects(
    () => gigachatComplete(env, MESSAGES, { fetcher }),
    (error) => {
      assert.ok(error instanceof GigaChatError);
      assert.equal(error.code, "RELAY_TLS");
      assert.match(error.message, /НУЦ/);
      assert.match(error.message, /NODE_EXTRA_CA_CERTS/);
      assert.ok(!error.message.includes(secret), "secret must not leak into the error");
      assert.ok(!/self-signed certificate/i.test(error.message), "upstream TLS diagnostics stay out");
      return true;
    },
  );
});

test("без URL воркер идёт напрямую в Сбер и не шлёт relay-заголовки", async () => {
  const calls = [];
  const fetcher = async (url, init = {}) => {
    calls.push({ url: String(url), headers: init.headers || {} });
    if (String(url).includes("ngw.devices.sberbank.ru")) {
      return json({ access_token: "direct-token", expires_at: Date.now() + 25 * 60_000 });
    }
    return json({ model: "GigaChat", choices: [{ message: { content: "direct-ok" } }] });
  };

  const env = { GIGACHAT_CREDENTIALS: "direct-credentials" };
  assert.equal(gigachatTransport(env), "direct");

  const result = await gigachatComplete(env, MESSAGES, { fetcher });
  assert.equal(result.content, "direct-ok");
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /^https:\/\/ngw\.devices\.sberbank\.ru:9443\/api\/v2\/oauth$/);
  assert.match(calls[1].url, /^https:\/\/gigachat\.devices\.sberbank\.ru\/api\/v1\/chat\/completions$/);
  assert.equal(calls[0].headers["x-relay-secret"], undefined);
  assert.equal(calls[1].headers["x-medbiohim-internal"], undefined);
});
