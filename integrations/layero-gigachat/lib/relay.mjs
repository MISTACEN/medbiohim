/**
 * Прокси GigaChat для резервного контура Layero (docs/DEPLOY-LAYERO.md, C1).
 *
 * Задача модуля — прозрачно переслать два запроса в Сбер:
 *   POST {BASE}/oauth            -> https://ngw.devices.sberbank.ru:9443/api/v2/oauth
 *   POST {BASE}/chat/completions -> https://gigachat.devices.sberbank.ru/api/v1/chat/completions
 *
 * Ключи и токены прокси не хранит: Authorization приходит от воркера и уходит
 * в Сбер как есть. Вход закрыт общим секретом (x-relay-secret, для совместимости
 * с текущим воркером принимается и x-medbiohim-internal с тем же значением).
 *
 * TLS: цепочка НУЦ Минцифры не входит в стандартное хранилище Node. Проверку
 * сертификата мы НЕ отключаем; правильный путь — NODE_EXTRA_CA_CERTS с
 * certs/russiantrustedca.pem. Ошибка доверия превращается в 502 GIGACHAT_TLS
 * с инструкцией. GIGACHAT_TLS_INSECURE=1 отключает проверку только для отладки
 * на своём стенде и пишет предупреждение в лог.
 *
 * Логи: только стадия и HTTP-код. Ни заголовки, ни тела, ни токены.
 */
import http from "node:http";
import https from "node:https";
import crypto from "node:crypto";

export const OAUTH_URL = "https://ngw.devices.sberbank.ru:9443/api/v2/oauth";
export const CHAT_URL = "https://gigachat.devices.sberbank.ru/api/v1/chat/completions";

/** Лимит тела запроса от воркера. */
export const MAX_BODY_BYTES = 64 * 1024;
/** Таймаут одного запроса в Сбер. */
export const UPSTREAM_TIMEOUT_MS = 30_000;
/** Предохранитель на ответ Сбера (chat/completions бывает крупным). */
const MAX_UPSTREAM_BYTES = 4 * 1024 * 1024;

const TLS_TRUST_CODES = new Set([
  "SELF_SIGNED_CERT_IN_CHAIN",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "CERT_UNTRUSTED",
  "CERT_HAS_EXPIRED",
  "CERT_NOT_YET_VALID",
  "ERR_TLS_CERT_ALTNAME_INVALID",
]);

const TLS_MESSAGE =
  "Node не доверяет цепочке НУЦ Минцифры. Положите корневой CA " +
  "(certs/russiantrustedca.pem) и задайте " +
  "NODE_EXTRA_CA_CERTS=/app/certs/russiantrustedca.pem, затем перезапустите приложение.";

class RelayFailure extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "RelayFailure";
    this.status = status;
    this.code = code;
  }
}

function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function upstreamResponse(status, body, contentType) {
  return new Response(body, {
    status: status >= 200 && status <= 599 ? status : 502,
    headers: {
      "content-type": contentType || "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function sha256(value) {
  return crypto.createHash("sha256").update(String(value), "utf8").digest();
}

/** Сравнение секрета постоянным по времени способом (без утечки длины). */
export function secretMatches(provided, expected) {
  if (!provided || !expected) return false;
  return crypto.timingSafeEqual(sha256(provided), sha256(expected));
}

function providedSecret(headers) {
  return (
    headers.get("x-relay-secret") ||
    headers.get("x-medbiohim-internal") ||
    ""
  );
}

async function readLimitedBody(request, limit = MAX_BODY_BYTES) {
  const declared = Number(request.headers.get("content-length") || "");
  if (Number.isFinite(declared) && declared > limit) {
    throw new RelayFailure(413, "BODY_TOO_LARGE", "Тело запроса больше 64 КБ");
  }
  if (!request.body) return Buffer.alloc(0);

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      try {
        await reader.cancel();
      } catch {
        /* reader already closed */
      }
      throw new RelayFailure(413, "BODY_TOO_LARGE", "Тело запроса больше 64 КБ");
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

function requestUpstream({
  url,
  method = "POST",
  headers,
  body,
  timeoutMs,
  insecureTls,
}) {
  return new Promise((resolve, reject) => {
    let target;
    try {
      target = new URL(url);
    } catch {
      reject(Object.assign(new Error("invalid upstream url"), { code: "ERR_INVALID_URL" }));
      return;
    }
    if (target.protocol !== "http:" && target.protocol !== "https:") {
      reject(Object.assign(new Error("unsupported protocol"), { code: "ERR_INVALID_PROTOCOL" }));
      return;
    }

    const transport = target.protocol === "http:" ? http : https;
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };

    const req = transport.request(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port || (target.protocol === "http:" ? 80 : 443),
        path: target.pathname + target.search,
        method,
        headers,
        // Проверка цепочки включена по умолчанию. insecureTls — только
        // GIGACHAT_TLS_INSECURE=1 на отладочном стенде.
        rejectUnauthorized: !insecureTls,
      },
      (res) => {
        const chunks = [];
        let total = 0;
        res.on("data", (chunk) => {
          total += chunk.byteLength;
          if (total > MAX_UPSTREAM_BYTES) {
            res.destroy();
            finish(
              reject,
              Object.assign(new Error("upstream response too large"), {
                code: "RESPONSE_TOO_LARGE",
              }),
            );
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          finish(resolve, {
            status: res.statusCode || 502,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
        res.on("error", (error) => finish(reject, error));
      },
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(Object.assign(new Error("upstream timeout"), { code: "ETIMEDOUT" }));
    });
    req.on("error", (error) => finish(reject, error));
    if (body && body.length) req.write(body);
    req.end();
  });
}

function isTlsTrustError(error) {
  const code = String(error?.code || "");
  if (TLS_TRUST_CODES.has(code)) return true;
  return /certificate|self signed|self-signed/i.test(String(error?.message || ""));
}

function failureResponse(error, stage, config) {
  if (error instanceof RelayFailure) {
    return jsonResponse(error.status, {
      ok: false,
      error: { code: error.code, message: error.message },
    });
  }

  if (isTlsTrustError(error)) {
    config.logger.log(`[gigachat-relay] stage=${stage} status=502 code=GIGACHAT_TLS`);
    return jsonResponse(502, {
      ok: false,
      error: { code: "GIGACHAT_TLS", message: TLS_MESSAGE },
    });
  }

  if (String(error?.code || "") === "ETIMEDOUT") {
    config.logger.log(`[gigachat-relay] stage=${stage} status=504 code=GIGACHAT_TIMEOUT`);
    return jsonResponse(504, {
      ok: false,
      error: { code: "GIGACHAT_TIMEOUT", message: "Сбер не ответил за 30 секунд" },
    });
  }

  const code = String(error?.code || "GIGACHAT_UPSTREAM").slice(0, 40);
  config.logger.log(`[gigachat-relay] stage=${stage} status=502 code=${code}`);
  return jsonResponse(502, {
    ok: false,
    error: { code: "GIGACHAT_UPSTREAM", message: "GigaChat недоступен через прокси" },
  });
}

/**
 * Создать обработчики прокси.
 *
 * @param {{
 *   secret?: string,
 *   oauthUrl?: string,
 *   chatUrl?: string,
 *   timeoutMs?: number,
 *   insecureTls?: boolean,
 *   transport?: Function,
 *   logger?: { log: Function, warn: Function },
 * }} [options]
 */
export function createRelay(options = {}) {
  const config = {
    secret: options.secret ?? String(process.env.GIGACHAT_RELAY_SECRET || "").trim(),
    oauthUrl: options.oauthUrl || process.env.GIGACHAT_OAUTH_URL || OAUTH_URL,
    chatUrl: options.chatUrl || process.env.GIGACHAT_CHAT_URL || CHAT_URL,
    timeoutMs: options.timeoutMs ?? UPSTREAM_TIMEOUT_MS,
    insecureTls:
      options.insecureTls ?? String(process.env.GIGACHAT_TLS_INSECURE || "") === "1",
    transport: options.transport || requestUpstream,
    logger: options.logger || console,
  };

  let insecureWarned = false;

  function warnInsecure() {
    if (!config.insecureTls || insecureWarned) return;
    insecureWarned = true;
    config.logger.warn(
      "[gigachat-relay] GIGACHAT_TLS_INSECURE=1: проверка цепочки TLS отключена (только отладка)",
    );
  }

  function authorized(request) {
    return secretMatches(providedSecret(request.headers), config.secret);
  }

  function guard(request, stage) {
    if (!config.secret) {
      config.logger.log(`[gigachat-relay] stage=${stage} status=503 code=RELAY_NOT_CONFIGURED`);
      return jsonResponse(503, {
        ok: false,
        error: {
          code: "RELAY_NOT_CONFIGURED",
          message: "GIGACHAT_RELAY_SECRET не задан на прокси",
        },
      });
    }
    if (!authorized(request)) {
      config.logger.log(`[gigachat-relay] stage=${stage} status=401`);
      return jsonResponse(401, {
        ok: false,
        error: { code: "UNAUTHORIZED", message: "Relay call only" },
      });
    }
    return null;
  }

  async function sendUpstream(stage, url, headers, body) {
    warnInsecure();
    return config.transport({
      url,
      method: "POST",
      headers,
      body,
      timeoutMs: config.timeoutMs,
      insecureTls: config.insecureTls,
    });
  }

  async function oauth(request) {
    const denied = guard(request, "oauth");
    if (denied) return denied;

    const authorization = request.headers.get("authorization") || "";
    if (!/^Basic\s+\S+$/i.test(authorization)) {
      return jsonResponse(422, {
        ok: false,
        error: { code: "VALIDATION", message: "Authorization: Basic *** обязателен" },
      });
    }

    let body;
    try {
      body = await readLimitedBody(request);
    } catch (error) {
      return failureResponse(error, "oauth", config);
    }
    if (!body.length) body = Buffer.from("scope=GIGACHAT_API_PERS");

    const headers = {
      authorization,
      "content-type": "application/x-www-form-urlencoded",
      rquid: request.headers.get("rquid") || crypto.randomUUID(),
      accept: "application/json",
      "content-length": String(body.length),
    };

    try {
      const upstream = await sendUpstream("oauth", config.oauthUrl, headers, body);
      config.logger.log(`[gigachat-relay] stage=oauth status=${upstream.status}`);
      return upstreamResponse(upstream.status, upstream.body, upstream.headers["content-type"]);
    } catch (error) {
      return failureResponse(error, "oauth", config);
    }
  }

  async function chat(request) {
    const denied = guard(request, "chat");
    if (denied) return denied;

    const authorization = request.headers.get("authorization") || "";
    if (!/^Bearer\s+\S+$/i.test(authorization)) {
      return jsonResponse(422, {
        ok: false,
        error: { code: "VALIDATION", message: "Authorization: Bearer *** обязателен" },
      });
    }

    let body;
    try {
      body = await readLimitedBody(request);
    } catch (error) {
      return failureResponse(error, "chat", config);
    }
    if (!body.length) {
      return jsonResponse(422, {
        ok: false,
        error: { code: "VALIDATION", message: "JSON-тело обязательно" },
      });
    }

    const headers = {
      authorization,
      "content-type": "application/json",
      accept: "application/json",
      "content-length": String(body.length),
    };

    try {
      const upstream = await sendUpstream("chat", config.chatUrl, headers, body);
      config.logger.log(`[gigachat-relay] stage=chat status=${upstream.status}`);
      return upstreamResponse(upstream.status, upstream.body, upstream.headers["content-type"]);
    } catch (error) {
      return failureResponse(error, "chat", config);
    }
  }

  function health() {
    return jsonResponse(200, { ok: true });
  }

  return { oauth, chat, health };
}
