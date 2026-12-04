import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRelay } from "../lib/relay.mjs";

const SECRET = "test-relay-secret";

function silentLogger() {
  const lines = [];
  return {
    lines,
    log: (...args) => lines.push(args.join(" ")),
    warn: (...args) => lines.push(args.join(" ")),
  };
}

async function startServer(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(resolve);
      }),
  };
}

function readBody(request) {
  return new Promise((resolve) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  });
}

function relayRequest(path, { body, headers = {} } = {}) {
  const clean = {};
  for (const [key, value] of Object.entries(headers)) {
    if (value !== undefined) clean[key] = value;
  }
  return new Request(`http://relay.local${path}`, {
    method: "POST",
    headers: clean,
    body,
  });
}

function oauthRequest(headers = {}, body = "scope=GIGACHAT_API_PERS") {
  return relayRequest("/oauth", {
    body,
    headers: {
      "x-relay-secret": SECRET,
      authorization: "Basic dGVzdC1jcmVkcw==",
      "content-type": "application/x-www-form-urlencoded",
      rquid: "11111111-1111-1111-1111-111111111111",
      ...headers,
    },
  });
}

function chatRequest(headers = {}, payload = { model: "GigaChat", messages: [{ role: "user", content: "привет" }] }) {
  return relayRequest("/chat/completions", {
    body: JSON.stringify(payload),
    headers: {
      "x-relay-secret": SECRET,
      authorization: "Bearer test-access-token",
      "content-type": "application/json",
      ...headers,
    },
  });
}

async function readJson(response) {
  return JSON.parse(await response.text());
}

test("GET /health отвечает {ok:true} и не раскрывает секретов", async () => {
  const relay = createRelay({ secret: SECRET, logger: silentLogger() });
  const response = relay.health();
  assert.equal(response.status, 200);
  const body = await readJson(response);
  assert.deepEqual(body, { ok: true });
});

test("без x-relay-secret — 401 и upstream не вызывается", async () => {
  let upstreamCalls = 0;
  const upstream = await startServer((_req, res) => {
    upstreamCalls += 1;
    res.end("{}");
  });
  const relay = createRelay({
    secret: SECRET,
    oauthUrl: `${upstream.url}/api/v2/oauth`,
    chatUrl: `${upstream.url}/api/v1/chat/completions`,
    logger: silentLogger(),
  });

  const missing = await relay.oauth(oauthRequest({ "x-relay-secret": undefined }));
  assert.equal(missing.status, 401);
  assert.equal((await readJson(missing)).error.code, "UNAUTHORIZED");

  const wrong = await relay.chat(chatRequest({ "x-relay-secret": "wrong" }));
  assert.equal(wrong.status, 401);

  assert.equal(upstreamCalls, 0);
  await upstream.close();
});

test("принимает x-medbiohim-internal (совместимость с воркером)", async () => {
  const seen = [];
  const upstream = await startServer(async (req, res) => {
    seen.push(req.headers);
    res.setHeader("content-type", "application/json");
    res.end('{"access_token":"t","expires_at":1}');
  });
  const relay = createRelay({
    secret: SECRET,
    oauthUrl: `${upstream.url}/api/v2/oauth`,
    logger: silentLogger(),
  });
  const response = await relay.oauth(
    oauthRequest({ "x-relay-secret": undefined, "x-medbiohim-internal": SECRET }),
  );
  assert.equal(response.status, 200);
  assert.equal(seen.length, 1);
  await upstream.close();
});

test("POST /oauth пересылает Basic, RqUID и form-тело, не пересылая секрет релея", async () => {
  let captured;
  const upstream = await startServer(async (req, res) => {
    captured = { method: req.method, url: req.url, headers: req.headers, body: await readBody(req) };
    res.statusCode = 200;
    res.setHeader("content-type", "application/json");
    res.end('{"access_token":"oauth-token-1","expires_at":1767225600000}');
  });

  const relay = createRelay({
    secret: SECRET,
    oauthUrl: `${upstream.url}/api/v2/oauth`,
    logger: silentLogger(),
  });
  const response = await relay.oauth(oauthRequest({}, "scope=GIGACHAT_API_PERS&foo=bar"));

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await readJson(response), {
    access_token: "oauth-token-1",
    expires_at: 1767225600000,
  });

  assert.equal(captured.method, "POST");
  assert.equal(captured.url, "/api/v2/oauth");
  assert.equal(captured.headers.authorization, "Basic dGVzdC1jcmVkcw==");
  assert.equal(captured.headers.rquid, "11111111-1111-1111-1111-111111111111");
  assert.equal(captured.headers["content-type"], "application/x-www-form-urlencoded");
  assert.equal(captured.body, "scope=GIGACHAT_API_PERS&foo=bar");
  assert.equal(captured.headers["x-relay-secret"], undefined);
  assert.equal(captured.headers["x-medbiohim-internal"], undefined);

  await upstream.close();
});

test("POST /oauth генерирует RqUID, если воркер его не прислал", async () => {
  let rquid;
  const upstream = await startServer((req, res) => {
    rquid = req.headers.rquid;
    res.setHeader("content-type", "application/json");
    res.end('{"access_token":"t"}');
  });
  const relay = createRelay({
    secret: SECRET,
    oauthUrl: upstream.url,
    logger: silentLogger(),
  });
  await relay.oauth(oauthRequest({ rquid: undefined }));
  assert.match(rquid, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  await upstream.close();
});

test("POST /chat/completions пересылает Bearer и JSON без изменений", async () => {
  let captured;
  const upstream = await startServer(async (req, res) => {
    captured = { headers: req.headers, body: await readBody(req) };
    res.setHeader("content-type", "application/json");
    res.end('{"choices":[{"message":{"content":"ответ"}}],"model":"GigaChat"}');
  });
  const relay = createRelay({
    secret: SECRET,
    chatUrl: `${upstream.url}/api/v1/chat/completions`,
    logger: silentLogger(),
  });

  const payload = { model: "GigaChat", temperature: 0.2, messages: [{ role: "user", content: "привет" }] };
  const response = await relay.chat(chatRequest({}, payload));
  assert.equal(response.status, 200);
  assert.equal((await readJson(response)).choices[0].message.content, "ответ");

  assert.equal(captured.headers.authorization, "Bearer test-access-token");
  assert.equal(captured.headers["content-type"], "application/json");
  assert.deepEqual(JSON.parse(captured.body), payload);
  await upstream.close();
});

test("код и тело ошибки Сбера пробрасываются как есть", async () => {
  const upstreamError = '{"code":4,"message":"Can\'t decode \'Authorization\' header"}';
  const upstream = await startServer((_req, res) => {
    res.statusCode = 401;
    res.setHeader("content-type", "application/json");
    res.end(upstreamError);
  });
  const relay = createRelay({
    secret: SECRET,
    chatUrl: upstream.url,
    logger: silentLogger(),
  });
  const response = await relay.chat(chatRequest());
  assert.equal(response.status, 401);
  assert.equal(await response.text(), upstreamError);
  await upstream.close();
});

test("таймаут upstream — 504 GIGACHAT_TIMEOUT", async () => {
  const upstream = await startServer(() => {
    /* намеренно не отвечаем */
  });
  const relay = createRelay({
    secret: SECRET,
    chatUrl: upstream.url,
    timeoutMs: 120,
    logger: silentLogger(),
  });

  const started = Date.now();
  const response = await relay.chat(chatRequest());
  const elapsed = Date.now() - started;

  assert.equal(response.status, 504);
  assert.equal((await readJson(response)).error.code, "GIGACHAT_TIMEOUT");
  assert.ok(elapsed < 2000, `таймаут сработал слишком поздно: ${elapsed} мс`);
  await upstream.close();
});

test("ошибка доверия CA — 502 GIGACHAT_TLS с инструкцией и без токена", async () => {
  const logger = silentLogger();
  const relay = createRelay({
    secret: SECRET,
    logger,
    transport: async () => {
      throw Object.assign(new Error("self-signed certificate in certificate chain"), {
        code: "SELF_SIGNED_CERT_IN_CHAIN",
      });
    },
  });

  const token = "super-secret-bearer-token";
  const response = await relay.chat(chatRequest({ authorization: `Bearer ${token}` }));
  const text = await response.text();

  assert.equal(response.status, 502);
  const body = JSON.parse(text);
  assert.equal(body.error.code, "GIGACHAT_TLS");
  assert.match(body.error.message, /NODE_EXTRA_CA_CERTS/);
  assert.match(body.error.message, /russiantrustedca\.pem/);
  assert.ok(!text.includes(token), "в ответе не должно быть токена");
  assert.ok(!text.includes(SECRET), "в ответе не должно быть секрета релея");
  assert.ok(!logger.lines.join("\n").includes(token), "в логах не должно быть токена");
  assert.ok(!logger.lines.join("\n").includes(SECRET), "в логах не должно быть секрета");
});

test("тело больше 64 КБ — 413 и upstream не вызывается", async () => {
  let upstreamCalls = 0;
  const upstream = await startServer((_req, res) => {
    upstreamCalls += 1;
    res.end("{}");
  });
  const relay = createRelay({
    secret: SECRET,
    chatUrl: upstream.url,
    logger: silentLogger(),
  });

  const big = JSON.stringify({ messages: [{ role: "user", content: "x".repeat(70 * 1024) }] });
  const response = await relay.chat(chatRequest({}, JSON.parse(big)));
  assert.equal(response.status, 413);
  assert.equal((await readJson(response)).error.code, "BODY_TOO_LARGE");
  assert.equal(upstreamCalls, 0);
  await upstream.close();
});

test("без GIGACHAT_RELAY_SECRET на прокси — 503, не открытый доступ", async () => {
  const relay = createRelay({ secret: "", logger: silentLogger() });
  const response = await relay.oauth(oauthRequest());
  assert.equal(response.status, 503);
  assert.equal((await readJson(response)).error.code, "RELAY_NOT_CONFIGURED");
});

test("без Authorization — 422 VALIDATION", async () => {
  const relay = createRelay({ secret: SECRET, logger: silentLogger() });
  const response = await relay.oauth(
    relayRequest("/oauth", { body: "scope=x", headers: { "x-relay-secret": SECRET } }),
  );
  assert.equal(response.status, 422);
  assert.equal((await readJson(response)).error.code, "VALIDATION");
});

test("GIGACHAT_TLS_INSECURE=1 предупреждает в логе и передаёт флаг транспорту", async () => {
  const logger = silentLogger();
  let seenInsecure;
  const relay = createRelay({
    secret: SECRET,
    logger,
    insecureTls: true,
    transport: async (params) => {
      seenInsecure = params.insecureTls;
      return { status: 200, headers: { "content-type": "application/json" }, body: Buffer.from('{"access_token":"t"}') };
    },
  });
  const response = await relay.oauth(oauthRequest());
  assert.equal(response.status, 200);
  assert.equal(seenInsecure, true);
  assert.ok(logger.lines.some((line) => line.includes("GIGACHAT_TLS_INSECURE=1")));
});
