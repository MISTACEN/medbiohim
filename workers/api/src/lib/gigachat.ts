/**
 * GigaChat client for server-side classification.
 *
 * GigaChat uses a certificate chain issued by the Russian Ministry of Digital
 * Development. Cloudflare Workers do not trust that chain, so a direct call from
 * the Worker fails with `SELF_SIGNED_CERT_IN_CHAIN`. We therefore support two
 * transports, relay first:
 *
 * 1. `GIGACHAT_FALLBACK_BASE_URL` — an HTTPS proxy on a host that has the
 *    Russian Trusted CA installed (Layero). It transparently forwards
 *    `POST {BASE}/oauth` and `POST {BASE}/chat/completions` to Sber. The worker
 *    authenticates to the proxy with `x-relay-secret` (and, for compatibility
 *    with the legacy caller, `x-medbiohim-internal`). Both must match the
 *    proxy's `GIGACHAT_RELAY_SECRET`.
 * 2. Direct OAuth + chat completions, used when no proxy URL is configured
 *    (local tests and runtimes that trust the certificate chain).
 *
 * `GIGACHAT_RELAY_URL` is accepted as a deprecated alias for the same proxy
 * base. Secrets and upstream response bodies never leave this module in errors.
 */
import type { Env } from "../env";

export type GigaChatMessage = { role: "system" | "user" | "assistant"; content: string };

export type GigaChatResult = {
  content: string;
  model: string;
  provider: "gigachat";
};

export class GigaChatError extends Error {
  code: "NOT_CONFIGURED" | "NOT_AVAILABLE" | "EMPTY_RESPONSE" | "RATE_LIMIT" | "RELAY_TLS";

  constructor(code: GigaChatError["code"], message: string) {
    super(message);
    this.name = "GigaChatError";
    this.code = code;
  }
}

type TokenCache = { token: string; expiresAt: number; cacheKey: string };
let tokenCache: TokenCache | null = null;
let relayTokenCache: TokenCache | null = null;

const RELAY_TLS_MESSAGE =
  "GIGACHAT_TLS: прокси GigaChat не доверяет цепочке НУЦ Минцифры — на Layero задайте " +
  "NODE_EXTRA_CA_CERTS=/app/certs/russiantrustedca.pem и перезапустите приложение.";
const RELAY_NOT_CONFIGURED_MESSAGE =
  "Прокси GigaChat не настроен: на Layero не задан GIGACHAT_RELAY_SECRET.";
const RELAY_UNAUTHORIZED_MESSAGE =
  "Прокси GigaChat отклонил секрет: GIGACHAT_RELAY_SECRET на воркере и на Layero не совпадают.";

function configuredToken(env: Env): string {
  return String(env.GIGACHAT_ACCESS_TOKEN || "").trim();
}

function configuredCredentials(env: Env): string {
  return String(env.GIGACHAT_CREDENTIALS || env.GIGACHAT_AUTH_KEY || "").trim();
}

/**
 * Base URL of the GigaChat proxy. `GIGACHAT_RELAY_URL` is a deprecated alias
 * kept so an old deployment does not lose its relay configuration.
 */
function relayBase(env: Env): string {
  return String(env.GIGACHAT_FALLBACK_BASE_URL || env.GIGACHAT_RELAY_URL || "")
    .trim()
    .replace(/\/+$/, "");
}

export function gigachatConfigured(env: Env): boolean {
  return Boolean(configuredToken(env) || configuredCredentials(env) || relayBase(env));
}

/** "relay" — задан HTTPS-прокси; "direct" — прямо из Worker. */
export function gigachatTransport(env: Env): "relay" | "direct" | "none" {
  if (!gigachatConfigured(env)) return "none";
  return relayBase(env) ? "relay" : "direct";
}

function normalizeMessages(messages: GigaChatMessage[]): GigaChatMessage[] {
  return messages
    .filter((message) => message && ["system", "user", "assistant"].includes(message.role))
    .map((message) => ({ role: message.role, content: String(message.content || "").slice(0, 12_000) }))
    .filter((message) => message.content.trim().length > 0);
}

async function fetchWithTimeout(
  fetcher: typeof fetch,
  input: string | URL,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetcher(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function readJson(response: Response): Promise<any> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Both headers carry the same shared secret: the Layero proxy reads
 * `x-relay-secret`, while the older caller sends `x-medbiohim-internal`.
 * Sending both keeps the proxy contract and the legacy path compatible.
 */
function relaySecretHeaders(env: Env): Record<string, string> {
  const secret = String(env.GIGACHAT_RELAY_SECRET || "").trim();
  if (!secret) return {};
  return { "x-relay-secret": secret, "x-medbiohim-internal": secret };
}

function relayUrl(env: Env, path: string): URL {
  const raw = relayBase(env);
  let url: URL;
  try {
    url = new URL(raw + path);
  } catch {
    throw new GigaChatError("NOT_CONFIGURED", "GIGACHAT_FALLBACK_BASE_URL задан некорректно");
  }
  if (url.protocol !== "https:") {
    throw new GigaChatError("NOT_CONFIGURED", "GIGACHAT_FALLBACK_BASE_URL должен быть HTTPS-адресом");
  }
  return url;
}

/**
 * Turn a proxy HTTP failure into a short Russian error. The proxy's own
 * message is never copied: it may contain upstream diagnostics, and the shared
 * secret must never reach the caller or logs.
 */
function relayFailure(status: number, body: any): GigaChatError {
  const relayCode = String(body?.error?.code || "");
  if (status === 502 && relayCode === "GIGACHAT_TLS") {
    return new GigaChatError("RELAY_TLS", RELAY_TLS_MESSAGE);
  }
  if (status === 503 && relayCode === "RELAY_NOT_CONFIGURED") {
    return new GigaChatError("NOT_CONFIGURED", RELAY_NOT_CONFIGURED_MESSAGE);
  }
  if (status === 503) {
    return new GigaChatError("NOT_AVAILABLE", "Прокси GigaChat временно недоступен (HTTP 503)");
  }
  if (status === 401) {
    return new GigaChatError("NOT_CONFIGURED", RELAY_UNAUTHORIZED_MESSAGE);
  }
  if (status === 429) {
    return new GigaChatError("RATE_LIMIT", "GigaChat ограничил частоту запросов");
  }
  if (status === 504 || relayCode === "GIGACHAT_TIMEOUT") {
    return new GigaChatError("NOT_AVAILABLE", "GigaChat не ответил через прокси за 30 секунд");
  }
  return new GigaChatError("NOT_AVAILABLE", `Прокси GigaChat недоступен (HTTP ${status})`);
}

async function relayAccessToken(env: Env, fetcher: typeof fetch, force = false): Promise<string> {
  const staticToken = configuredToken(env);
  if (staticToken) return staticToken;

  const credentials = configuredCredentials(env);
  if (!credentials) {
    throw new GigaChatError("NOT_CONFIGURED", "GigaChat credentials are not configured");
  }
  const cacheKey = relayBase(env) + "\n" + credentials;
  if (!force && relayTokenCache && relayTokenCache.cacheKey === cacheKey && relayTokenCache.expiresAt > Date.now() + 90_000) {
    return relayTokenCache.token;
  }

  const endpoint = relayUrl(env, "/oauth");
  let response: Response;
  try {
    response = await fetchWithTimeout(fetcher, endpoint, {
      method: "POST",
      headers: {
        authorization: "Basic " + credentials,
        "content-type": "application/x-www-form-urlencoded",
        "RqUID": crypto.randomUUID(),
        accept: "application/json",
        ...relaySecretHeaders(env),
      },
      body: new URLSearchParams({ scope: env.GIGACHAT_SCOPE || "GIGACHAT_API_PERS" }).toString(),
    }, 15_000);
  } catch {
    throw new GigaChatError("NOT_AVAILABLE", "Прокси GigaChat недоступен — проверьте GIGACHAT_FALLBACK_BASE_URL");
  }

  const body = await readJson(response);
  const token = typeof body?.access_token === "string" ? body.access_token.trim() : "";
  if (!response.ok || !token) throw relayFailure(response.status, body);

  const expiresAt = Number(body?.expires_at) > 0
    ? Number(body.expires_at)
    : Date.now() + 25 * 60_000;
  relayTokenCache = { token, expiresAt, cacheKey };
  return token;
}

async function callRelay(
  env: Env,
  messages: GigaChatMessage[],
  temperature: number,
  maxTokens: number,
  fetcher: typeof fetch
): Promise<GigaChatResult> {
  // Validate before issuing requests: a bad base URL is a configuration error.
  const endpoint = relayUrl(env, "/chat/completions");
  const model = env.GIGACHAT_MODEL || "GigaChat";
  let token = await relayAccessToken(env, fetcher);

  const send = async (accessTokenValue: string) => {
    try {
      return await fetchWithTimeout(fetcher, endpoint, {
        method: "POST",
        headers: {
          authorization: "Bearer " + accessTokenValue,
          "content-type": "application/json",
          accept: "application/json",
          ...relaySecretHeaders(env),
        },
        body: JSON.stringify({
          model,
          temperature,
          max_tokens: maxTokens,
          messages,
        }),
      }, 25_000);
    } catch {
      throw new GigaChatError("NOT_AVAILABLE", "Прокси GigaChat недоступен");
    }
  };

  let response = await send(token);
  if (response.status === 401 && !configuredToken(env)) {
    token = await relayAccessToken(env, fetcher, true);
    response = await send(token);
  }
  const body = await readJson(response);
  if (!response.ok) throw relayFailure(response.status, body);
  const content = body?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new GigaChatError("EMPTY_RESPONSE", "GigaChat вернул пустой ответ");
  }
  return {
    content: content.trim(),
    model: String(body?.model || model),
    provider: "gigachat",
  };
}

async function accessToken(env: Env, fetcher: typeof fetch, force = false): Promise<string> {
  const staticToken = configuredToken(env);
  if (staticToken) return staticToken;

  if (!force && tokenCache && tokenCache.expiresAt > Date.now() + 90_000) {
    return tokenCache.token;
  }

  const credentials = configuredCredentials(env);
  if (!credentials) throw new GigaChatError("NOT_CONFIGURED", "GigaChat credentials are not configured");

  let response: Response;
  try {
    response = await fetchWithTimeout(fetcher, "https://ngw.devices.sberbank.ru:9443/api/v2/oauth", {
      method: "POST",
      headers: {
        authorization: "Basic " + credentials,
        "content-type": "application/x-www-form-urlencoded",
        "RqUID": crypto.randomUUID(),
        accept: "application/json",
      },
      body: new URLSearchParams({ scope: env.GIGACHAT_SCOPE || "GIGACHAT_API_PERS" }),
    }, 15_000);
  } catch {
    throw new GigaChatError("NOT_AVAILABLE", "GigaChat OAuth is unavailable");
  }
  const body = await readJson(response);
  const token = typeof body?.access_token === "string" ? body.access_token.trim() : "";
  if (!response.ok || !token) {
    if (response.status === 429) throw new GigaChatError("RATE_LIMIT", "GigaChat OAuth rate limit");
    throw new GigaChatError("NOT_AVAILABLE", "GigaChat OAuth failed");
  }
  const expiresAt = Number(body?.expires_at) > 0
    ? Number(body.expires_at)
    : Date.now() + 25 * 60_000;
  tokenCache = { token, expiresAt, cacheKey: "direct" };
  return token;
}

async function callDirect(
  env: Env,
  messages: GigaChatMessage[],
  temperature: number,
  maxTokens: number,
  fetcher: typeof fetch
): Promise<GigaChatResult> {
  let token = await accessToken(env, fetcher);
  const base = String(env.GIGACHAT_BASE_URL || "https://gigachat.devices.sberbank.ru/api/v1").replace(/\/+$/, "");
  const model = env.GIGACHAT_MODEL || "GigaChat";

  const send = async (accessTokenValue: string) => {
    try {
      return await fetchWithTimeout(fetcher, base + "/chat/completions", {
        method: "POST",
        headers: {
          authorization: "Bearer " + accessTokenValue,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          model,
          temperature,
          max_tokens: maxTokens,
          messages,
        }),
      }, 25_000);
    } catch {
      throw new GigaChatError("NOT_AVAILABLE", "GigaChat is unavailable");
    }
  };

  let response = await send(token);
  if (response.status === 401) {
    token = await accessToken(env, fetcher, true);
    response = await send(token);
  }
  const body = await readJson(response);
  if (response.status === 429) throw new GigaChatError("RATE_LIMIT", "GigaChat rate limit");
  if (!response.ok) throw new GigaChatError("NOT_AVAILABLE", "GigaChat request failed");
  const content = body?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new GigaChatError("EMPTY_RESPONSE", "GigaChat returned empty content");
  }
  return {
    content: content.trim(),
    model: String(body?.model || model),
    provider: "gigachat",
  };
}

export async function gigachatComplete(
  env: Env,
  messages: GigaChatMessage[],
  options: { temperature?: number; maxTokens?: number; fetcher?: typeof fetch } = {}
): Promise<GigaChatResult> {
  const safeMessages = normalizeMessages(messages);
  if (!safeMessages.length) throw new GigaChatError("NOT_CONFIGURED", "Empty GigaChat context");
  const fetcher = options.fetcher || fetch;
  const temperature = Number.isFinite(options.temperature) ? Math.max(0, Math.min(1, Number(options.temperature))) : 0.1;
  const maxTokens = Number.isFinite(options.maxTokens) ? Math.max(64, Math.min(4000, Number(options.maxTokens))) : 1200;

  if (relayBase(env)) {
    return callRelay(env, safeMessages, temperature, maxTokens, fetcher);
  }
  if (!configuredToken(env) && !configuredCredentials(env)) {
    throw new GigaChatError("NOT_CONFIGURED", "GigaChat is not configured");
  }
  return callDirect(env, safeMessages, temperature, maxTokens, fetcher);
}
