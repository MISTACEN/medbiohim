#!/usr/bin/env node
/**
 * Аудит ИИ-провайдеров MEDBIOHIM: что настроено, что реально отвечает и что
 * именно нужно задать, чтобы включить остальное.
 *
 * Скрипт ничего не меняет и не печатает значений секретов: только имена
 * переменных, имена моделей и статусы. Матрица строится функцией
 * getAiProviderStatus из workers/api/src/lib/legacy-ports/ai-chat.js — тем же
 * кодом, что отдаёт GET /api/v1/ai/providers, поэтому причины недоступности
 * совпадают с продакшеном дословно.
 *
 * Живые проверки — только когда ключ есть:
 *   Gemini     GET /v1beta/models + пробный generateContent «2+2?» на 1 токен.
 *              Каталог перечисляет и модели, которые этому ключу уже отдают
 *              404 «no longer available to new users», поэтому одной сверки
 *              с каталогом мало: 404 → «модель недоступна этому ключу»,
 *              503 → «перегружена, попробуйте позже», 200 → «работает».
 *   OpenRouter GET /api/v1/models + пробный chat/completions: 402 Payment
 *              Required = на аккаунте нет средств, провайдер нерабочий.
 *   GigaChat   OAuth ngw.devices.sberbank.ru (Basic = base64(client_id:client_secret)).
 *              При TLS/сетевой ошибке — повтор через прокси Layero
 *              (GIGACHAT_FALLBACK_BASE_URL + GIGACHAT_RELAY_SECRET, /oauth).
 *              Токен не печатается: только вердикт и срок жизни.
 *   Groq       GET /openai/v1/models — сверка GROQ_MODEL с каталогом.
 *   OpenAI, Mistral — сверка *_MODEL с каталогом (если ключ задан).
 *
 * Запуск:
 *   node tools/ai/check_providers.mjs            # матрица, пробы, команды
 *   node tools/ai/check_providers.mjs --json     # машинный вывод
 *   node tools/ai/check_providers.mjs --strict   # exit 1, если фича без провайдера
 *   node tools/ai/check_providers.mjs --no-live  # без сетевых проб
 *   node tools/ai/check_providers.mjs --provider=gigachat  # только GigaChat
 *
 * Env читается как у воркера: .env.local, затем workers/api/.dev.vars
 * (перекрывает), затем process.env (перекрывает). Значения не логируются.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "..", "..");
const AI_CHAT_PATH = path.join(REPO, "workers", "api", "src", "lib", "legacy-ports", "ai-chat.js");

const ARGV = process.argv.slice(2);
const WANT_JSON = ARGV.includes("--json");
const STRICT = ARGV.includes("--strict");
const NO_LIVE = ARGV.includes("--no-live");
const ENV_ONLY = ARGV.includes("--env-only");

if (ARGV.includes("--help") || ARGV.includes("-h")) {
  process.stdout.write(
    [
      "Аудит ИИ-провайдеров MEDBIOHIM.",
      "",
      "  node tools/ai/check_providers.mjs            матрица, живые пробы моделей, команды включения",
      "  node tools/ai/check_providers.mjs --json     машинный вывод (секреты не печатаются)",
      "  node tools/ai/check_providers.mjs --strict   exit 1, если хоть одна ИИ-фича без провайдера",
      "  node tools/ai/check_providers.mjs --no-live  без сетевых проб (офлайн/CI)",
      "  node tools/ai/check_providers.mjs --env-only только process.env (проверка CI без файлов)",
      "  node tools/ai/check_providers.mjs --provider=<id>  только один провайдер",
      "      id: openai | groq | gigachat | gemini | mistral | openrouter",
      "",
      "GigaChat проверяется живым OAuth: нужен GIGACHAT_CREDENTIALS (base64 client_id:client_secret).",
      "Если Сбер не виден напрямую (TLS/сеть), проба пойдёт через прокси Layero:",
      "GIGACHAT_FALLBACK_BASE_URL + GIGACHAT_RELAY_SECRET. Токен и секреты не печатаются.",
      "",
    ].join("\n"),
  );
  process.exit(0);
}

/** Переменные, которые вообще интересуют аудит. Остальное из env не читаем. */
const INTEREST = [
  "OPENAI_API_KEY",
  "OPENAI_MODEL",
  "GROQ_API_KEY",
  "GROQ_MODEL",
  "GIGACHAT_CREDENTIALS",
  "GIGACHAT_ACCESS_TOKEN",
  "GIGACHAT_MODEL",
  "GIGACHAT_SCOPE",
  "GIGACHAT_FALLBACK_BASE_URL",
  "GIGACHAT_RELAY_SECRET",
  "LLM_PRIMARY_API_KEY",
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
  "MISTRAL_API_KEY",
  "MISTRAL_MODEL",
  "OPENROUTER_API_KEY",
  "OPENROUTER_MODEL",
  "AI_BACKEND_REGION",
  "AI_CHAT_PRIMARY_PROVIDER",
  "GEMINI_VERCEL_PROXY_URL",
  "GEMINI_VERCEL_PROXY_SECRET",
  "OCR_API_URL",
  "OCR_API_KEY",
  "OCR_MODEL",
];

const PROVIDER_ORDER = ["openai", "groq", "gigachat", "gemini", "mistral", "openrouter"];

/** `--provider=gigachat` (или `--provider gigachat`) — сузить отчёт до одного. */
function parseProviderFilter(argv) {
  let value = "";
  const inline = argv.find((arg) => arg.startsWith("--provider="));
  if (inline) value = inline.slice("--provider=".length);
  else {
    const index = argv.indexOf("--provider");
    if (index >= 0) value = String(argv[index + 1] ?? "");
  }
  value = value.trim().toLowerCase();
  if (!value) return null;
  return PROVIDER_ORDER.includes(value) ? value : { invalid: value };
}

const PROVIDER_FILTER = parseProviderFilter(ARGV);
if (PROVIDER_FILTER && PROVIDER_FILTER.invalid) {
  process.stderr.write(
    `неизвестный провайдер: ${PROVIDER_FILTER.invalid}; доступны: ${PROVIDER_ORDER.join(", ")}\n`,
  );
  process.exit(2);
}

/** Какие переменные включают провайдера и какие модели он читает. */
const PROVIDER_ENV = {
  openai: { keys: ["OPENAI_API_KEY"], modelVar: "OPENAI_MODEL", defaultModel: "gpt-4.1-mini" },
  groq: { keys: ["GROQ_API_KEY"], modelVar: "GROQ_MODEL", defaultModel: "openai/gpt-oss-20b" },
  gigachat: {
    keys: ["GIGACHAT_CREDENTIALS", "GIGACHAT_ACCESS_TOKEN", "LLM_PRIMARY_API_KEY"],
    modelVar: "GIGACHAT_MODEL",
    defaultModel: "GigaChat-2-Max",
  },
  gemini: { keys: ["GEMINI_API_KEY"], modelVar: "GEMINI_MODEL", defaultModel: "gemini-3.6-flash" },
  mistral: { keys: ["MISTRAL_API_KEY"], modelVar: "MISTRAL_MODEL", defaultModel: "mistral-small-latest" },
  openrouter: {
    keys: ["OPENROUTER_API_KEY", "OPENROUTER_MODEL"],
    modelVar: "OPENROUTER_MODEL",
    defaultModel: "openrouter/auto",
  },
};

const TITLES = {
  openai: "OpenAI",
  groq: "Groq",
  gigachat: "GigaChat",
  gemini: "Gemini",
  mistral: "Mistral",
  openrouter: "OpenRouter",
};

const LIVE_TIMEOUT_MS = Number(process.env.AI_AUDIT_TIMEOUT_MS || 9000);

/* ------------------------------------------------------------------ env --- */

function readEnvFile(absPath) {
  let text;
  try {
    const stat = fs.statSync(absPath);
    if (!stat.isFile() || stat.size > 512_000) return null;
    text = fs.readFileSync(absPath, "utf8");
  } catch {
    return null;
  }
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("export ")) line = line.slice(7).trim();
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

function loadEnv() {
  const env = {};
  const keySource = {};
  const sources = [];
  const files = [
    { file: ".env.local", label: ".env.local" },
    { file: path.join("workers", "api", ".dev.vars"), label: "workers/api/.dev.vars" },
  ];

  for (const entry of files) {
    const parsed = ENV_ONLY ? null : readEnvFile(path.join(REPO, entry.file));
    const found = parsed ? Object.keys(parsed).filter((k) => INTEREST.includes(k)).length : 0;
    sources.push({ file: entry.label, exists: Boolean(parsed), skipped: ENV_ONLY, aiKeys: found, values: 0 });
    if (!parsed) continue;
    for (const key of INTEREST) {
      if (parsed[key] === undefined) continue;
      env[key] = parsed[key];
      keySource[key] = entry.label;
      sources[sources.length - 1].values += 1;
    }
  }

  let fromProcess = 0;
  for (const key of INTEREST) {
    const value = process.env[key];
    if (value === undefined || value === "") continue;
    env[key] = value;
    keySource[key] = "process.env";
    fromProcess += 1;
  }
  sources.push({ file: "process.env", exists: true, aiKeys: fromProcess, values: fromProcess });

  return { env, keySource, sources };
}

/* ------------------------------------------------------------- redaction --- */

/** Значения, которые нельзя печатать даже случайно (в т.ч. из тел ошибок). */
function secretValues(env) {
  const values = new Set();
  for (const [key, value] of Object.entries(env)) {
    if (!/(KEY|SECRET|TOKEN|CREDENTIAL|PASSWORD)/i.test(key)) continue;
    const text = String(value ?? "").trim();
    // Короткие значения («1», «true») — не секреты и дают ложные срабатывания.
    if (text.length >= 8) values.add(text);
  }
  return [...values].sort((a, b) => b.length - a.length);
}

function makeRedactor(env) {
  const secrets = secretValues(env);
  return (text) => {
    let out = String(text);
    for (const secret of secrets) out = out.split(secret).join("***");
    return out.replace(/\bBearer\s+[A-Za-z0-9._~+\/=-]{8,}/g, "Bearer ***");
  };
}

/* ------------------------------------------------------------------ http --- */

function describeNetworkError(error) {
  const name = error?.name || "Error";
  if (name === "TimeoutError" || name === "AbortError") return "таймаут сети";
  const code = error?.cause?.code || error?.cause?.errno || error?.code || "";
  const message = String(error?.cause?.message || error?.message || "").split("\n")[0];
  const detail = code || message;
  return detail ? `сеть недоступна (${detail})` : "сеть недоступна";
}

async function timedFetch(url, init = {}, timeoutMs = LIVE_TIMEOUT_MS) {
  const started = Date.now();
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    return { res, ms: Date.now() - started };
  } catch (error) {
    return { error: describeNetworkError(error), ms: Date.now() - started };
  }
}

/** Короткое сообщение об ошибке провайдера; ключей в телах нет, но режем всё равно. */
async function errorMessage(res) {
  const text = await res.text().catch(() => "");
  try {
    const parsed = JSON.parse(text);
    const message =
      parsed?.error?.message ?? parsed?.error ?? parsed?.message ?? parsed?.detail ?? "";
    if (typeof message === "string" && message.trim()) {
      return message.replace(/\s+/g, " ").trim().slice(0, 240);
    }
  } catch {
    /* не JSON */
  }
  return text.replace(/\s+/g, " ").trim().slice(0, 200);
}

function authKeys(id) {
  return PROVIDER_ENV[id].keys.filter((key) => !key.endsWith("_MODEL"));
}

function isKeyPresent(env, id) {
  return authKeys(id).some((key) => String(env[key] ?? "").trim() !== "");
}

function configuredModel(env, id) {
  const meta = PROVIDER_ENV[id];
  const raw = String(env[meta.modelVar] ?? "").trim();
  return raw ? raw : meta.defaultModel;
}

/* ------------------------------------------------------------ live checks --- */

function geminiProbeVerdict(httpStatus, detail) {
  if (httpStatus === 200) return { verdict: "works", text: "работает" };
  if (httpStatus === 404) {
    return { verdict: "model_unavailable", text: "модель недоступна этому ключу (404)" };
  }
  if (httpStatus === 503) return { verdict: "overloaded", text: "модель перегружена, попробуйте позже (503)" };
  if (httpStatus === 429) return { verdict: "rate_limited", text: `квота исчерпана (429)${detail ? ": " + detail : ""}` };
  if (httpStatus === 401 || httpStatus === 403) {
    return { verdict: "key_rejected", text: `ключ отклонён (${httpStatus})${detail ? ": " + detail : ""}` };
  }
  return { verdict: "http_error", text: `HTTP ${httpStatus}${detail ? ": " + detail : ""}` };
}

async function geminiCatalog(env) {
  const key = String(env.GEMINI_API_KEY ?? "").trim();
  const ids = [];
  let pageToken = "";
  for (let page = 0; page < 4; page += 1) {
    const url = new URL("https://generativelanguage.googleapis.com/v1beta/models");
    url.searchParams.set("pageSize", "200");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const r = await timedFetch(url, {
      headers: { "x-goog-api-key": key, accept: "application/json" },
    });
    if (r.error) return { ok: false, network: r.error };
    if (!r.res.ok) return { ok: false, status: r.res.status, detail: await errorMessage(r.res) };
    const payload = await r.res.json().catch(() => null);
    for (const model of Array.isArray(payload?.models) ? payload.models : []) {
      const id = String(model?.name || "").replace(/^models\//, "");
      if (!id) continue;
      ids.push({ id, methods: Array.isArray(model?.supportedGenerationMethods) ? model.supportedGenerationMethods : [] });
    }
    pageToken = String(payload?.nextPageToken || "");
    if (!pageToken) break;
  }
  return { ok: true, ids };
}

async function geminiProbe(env, model) {
  const proxyUrl = String(env.GEMINI_VERCEL_PROXY_URL ?? "").trim();
  const proxySecret = String(env.GEMINI_VERCEL_PROXY_SECRET ?? "").trim();

  if (proxyUrl && proxySecret) {
    // Боевой путь из RU: воркер → прокси на Vercel → Gemini. Каталог через
    // прокси не отдаётся (маршрут принимает только generateContent-запрос).
    const r = await timedFetch(proxyUrl, {
      method: "POST",
      headers: { authorization: "Bearer " + proxySecret, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 1,
        messages: [{ role: "user", content: "2+2?" }],
      }),
    });
    if (r.error) return { via: "proxy", verdict: "network_error", text: `прокси: ${r.error}` };
    if (r.res.ok) {
      const body = await r.res.json().catch(() => null);
      return body?.text || body?.model
        ? { via: "proxy", verdict: "works", text: "работает через прокси" }
        : { via: "proxy", verdict: "http_error", text: "прокси ответил 200 без текста" };
    }
    const detail = await errorMessage(r.res);
    if (r.res.status === 401) {
      return { via: "proxy", verdict: "proxy_unauthorized", text: `прокси: 401 — GEMINI_VERCEL_PROXY_SECRET не совпадает${detail ? ": " + detail : ""}` };
    }
    if (r.res.status === 503) {
      return { via: "proxy", verdict: "proxy_no_key", text: `прокси: 503 — на Vercel не задан GEMINI_API_KEY${detail ? ": " + detail : ""}` };
    }
    return { via: "proxy", ...geminiProbeVerdict(r.res.status, detail) };
  }

  const key = String(env.GEMINI_API_KEY ?? "").trim();
  const endpoint =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(model) +
    ":generateContent";
  const body = (maxOutputTokens) =>
    JSON.stringify({
      contents: [{ role: "user", parts: [{ text: "2+2?" }] }],
      generationConfig: { temperature: 0, maxOutputTokens },
    });

  let r = await timedFetch(endpoint, {
    method: "POST",
    headers: { "x-goog-api-key": key, "content-type": "application/json" },
    body: body(1),
  });
  if (r.error) return { via: "direct", verdict: "network_error", text: r.error };

  let httpStatus = r.res.status;
  let detail = r.res.ok ? "" : await errorMessage(r.res);

  // Thinking-модели иногда отклоняют maxOutputTokens=1 как слишком маленький —
  // это не «модель недоступна», поэтому один повтор с 8 токенами.
  if (httpStatus === 400 && /output.?token|maxOutputTokens|too small|minimum/i.test(detail)) {
    const retry = await timedFetch(endpoint, {
      method: "POST",
      headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: body(8),
    });
    if (retry.error) return { via: "direct", verdict: "network_error", text: retry.error };
    if (retry.res.ok) {
      return { via: "direct", verdict: "works", text: "работает (1 токен отклонён, повтор с 8 прошёл)" };
    }
    httpStatus = retry.res.status;
    detail = await errorMessage(retry.res);
  }

  if (httpStatus === 200) return { via: "direct", verdict: "works", text: "работает" };
  return { via: "direct", ...geminiProbeVerdict(httpStatus, detail) };
}

function proxyConfigured(env) {
  return Boolean(
    String(env.GEMINI_VERCEL_PROXY_URL ?? "").trim() && String(env.GEMINI_VERCEL_PROXY_SECRET ?? "").trim(),
  );
}

async function geminiCheck(env) {
  const model = configuredModel(env, "gemini");
  const result = { provider: "gemini", model, catalog: null, inCatalog: null, probe: null };

  if (proxyConfigured(env)) {
    result.catalog = {
      status: "skipped",
      detail: "каталог через Vercel-прокси недоступен: прокси отдаёт только generateContent",
    };
  } else {
    const catalog = await geminiCatalog(env);
    if (catalog.ok) {
      result.catalog = { status: "ok", count: catalog.ids.length };
      result.inCatalog = catalog.ids.some((entry) => entry.id === model);
      const entry = catalog.ids.find((item) => item.id === model);
      if (entry && entry.methods.length && !entry.methods.includes("generateContent")) {
        result.catalog.detail = "модель в каталоге, но без generateContent";
      }
    } else if (catalog.network) {
      result.catalog = { status: "network_error", detail: catalog.network };
    } else {
      result.catalog = { status: `http_${catalog.status}`, detail: catalog.detail };
    }
  }

  result.probe = NO_LIVE
    ? { verdict: "skipped", text: "проба отключена (--no-live)" }
    : await geminiProbe(env, model);
  return result;
}

async function openRouterCatalog() {
  const r = await timedFetch("https://openrouter.ai/api/v1/models", {
    headers: { accept: "application/json" },
  });
  if (r.error) return { ok: false, network: r.error };
  if (!r.res.ok) return { ok: false, status: r.res.status, detail: await errorMessage(r.res) };
  const payload = await r.res.json().catch(() => null);
  const ids = (Array.isArray(payload?.data) ? payload.data : [])
    .map((model) => String(model?.id || ""))
    .filter(Boolean);
  return { ok: true, ids };
}

async function openRouterCheck(env) {
  const key = String(env.OPENROUTER_API_KEY ?? "").trim();
  const configured = String(env.OPENROUTER_MODEL ?? "").trim();
  const model = configured || "openrouter/auto";
  const result = { provider: "openrouter", model: configured || "", sentModel: model, catalog: null, inCatalog: null, probe: null };

  const catalog = await openRouterCatalog();
  if (catalog.ok) {
    result.catalog = { status: "ok", count: catalog.ids.length };
    // Имена вида vendor/model; openrouter/auto — не запись каталога, а маршрут.
    result.inCatalog = configured
      ? catalog.ids.includes(configured) || catalog.ids.some((id) => id.endsWith("/" + configured))
      : null;
  } else if (catalog.network) {
    result.catalog = { status: "network_error", detail: catalog.network };
  } else {
    result.catalog = { status: `http_${catalog.status}`, detail: catalog.detail };
  }

  if (NO_LIVE) {
    result.probe = { verdict: "skipped", text: "проба отключена (--no-live)" };
    return result;
  }

  // Дешёвый реальный вызов: 402 приходит не от каталога (он публичный), а от
  // генерации, когда на аккаунте нет средств.
  const r = await timedFetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      authorization: "Bearer " + key,
      "content-type": "application/json",
      "HTTP-Referer": "https://medbiohim.vercel.app",
      "X-Title": "MEDBIOHIM provider audit",
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: "2+2?" }],
      max_tokens: 1,
      temperature: 0,
    }),
  });
  if (r.error) {
    result.probe = { verdict: "network_error", text: r.error };
    return result;
  }
  if (r.res.ok) {
    result.probe = { verdict: "works", text: "работает" };
    return result;
  }
  const detail = await errorMessage(r.res);
  const status = r.res.status;
  if (status === 402) {
    result.probe = {
      verdict: "no_credits",
      text: "402 Payment Required — на аккаунте нет средств, провайдер нерабочий" + (detail ? ` (${detail})` : ""),
    };
  } else if (status === 404) {
    result.probe = { verdict: "model_unavailable", text: `МОДЕЛИ НЕТ: ${model}${detail ? " — " + detail : ""}` };
  } else if (status === 401 || status === 403) {
    result.probe = { verdict: "key_rejected", text: `ключ отклонён (${status})${detail ? ": " + detail : ""}` };
  } else if (status === 429) {
    result.probe = { verdict: "rate_limited", text: `лимит запросов (429)${detail ? ": " + detail : ""}` };
  } else {
    result.probe = { verdict: "http_error", text: `HTTP ${status}${detail ? ": " + detail : ""}` };
  }
  return result;
}

/** Каталог в стиле OpenAI (Groq, OpenAI, Mistral): GET {base}/models. */
async function openAiStyleCatalog(baseUrl, key) {
  const r = await timedFetch(baseUrl.replace(/\/+$/, "") + "/models", {
    headers: { authorization: "Bearer " + key, accept: "application/json" },
  });
  if (r.error) return { ok: false, network: r.error };
  if (!r.res.ok) return { ok: false, status: r.res.status, detail: await errorMessage(r.res) };
  const payload = await r.res.json().catch(() => null);
  const ids = (Array.isArray(payload?.data) ? payload.data : [])
    .map((model) => String(model?.id || ""))
    .filter(Boolean);
  return { ok: true, ids };
}

async function catalogCheck(env, id, baseUrl, extra = {}) {
  const model = configuredModel(env, id);
  const keyVar = PROVIDER_ENV[id].keys[0];
  const key = String(env[keyVar] ?? "").trim();
  const result = {
    provider: id,
    model,
    catalog: null,
    inCatalog: null,
    probe: { verdict: "skipped", text: "имя модели сверяется с каталогом провайдера" },
  };
  const catalog = await openAiStyleCatalog(baseUrl, key);
  if (catalog.ok) {
    const ids = extra.filter ? catalog.ids.filter((name) => !extra.filter.test(name)) : catalog.ids;
    result.catalog = { status: "ok", count: ids.length };
    result.inCatalog = ids.includes(model);
  } else if (catalog.network) {
    result.catalog = { status: "network_error", detail: catalog.network };
  } else {
    result.catalog = { status: `http_${catalog.status}`, detail: catalog.detail };
  }
  return result;
}

/* ------------------------------------------------------- GigaChat (Сбер) --- */

const GIGACHAT_OAUTH_URL = "https://ngw.devices.sberbank.ru:9443/api/v2/oauth";

/** GIGACHAT_CREDENTIALS из кабинета Сбера — base64(client_id:client_secret). */
function gigachatCredentialsShape(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return { ok: false, reason: "значение пустое" };
  if (!/^[A-Za-z0-9+/=_-]{16,}$/.test(text)) {
    return { ok: false, reason: "не base64: посторонние символы или слишком короткое значение" };
  }
  let decoded = "";
  try {
    decoded = Buffer.from(text, "base64").toString("utf8");
  } catch {
    decoded = "";
  }
  if (!decoded.includes(":")) return { ok: false, reason: "в base64 нет client_id:client_secret" };
  return { ok: true };
}

/** «сеть недоступна (CERT_X)» → «CERT_X»: код читается, обёртка мешает. */
function networkCode(text) {
  const match = String(text ?? "").match(/\(([^()]*)\)\s*$/);
  return (match ? match[1] : String(text ?? "")).trim();
}

function isTlsFailure(text) {
  return /CERT|SSL|TLS|EPROTO|self[- ]?signed|unable to verify|handshake|certificate/i.test(String(text ?? ""));
}

function tokenLifetimeMinutes(expiresAt) {
  const ms = Number(expiresAt);
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return Math.max(1, Math.round((ms - Date.now()) / 60_000));
}

/**
 * Один OAuth-заход. `via` — «direct» (Сбер) или «proxy» (Layero).
 * Возвращает только вердикт и человеческий текст: access_token наружу не идёт.
 */
async function gigachatOAuthAttempt(env, { via, url }) {
  const credentials = String(env.GIGACHAT_CREDENTIALS ?? "").trim();
  const scope = String(env.GIGACHAT_SCOPE ?? "").trim() || "GIGACHAT_API_PERS";
  const relay = String(env.GIGACHAT_RELAY_SECRET ?? "").trim();
  const headers = {
    authorization: "Basic " + credentials,
    "content-type": "application/x-www-form-urlencoded",
    accept: "application/json",
    RqUID: crypto.randomUUID(),
  };
  if (via === "proxy" && relay) {
    // Контракт прокси — x-relay-secret; сам воркер шлёт x-medbiohim-internal,
    // поэтому дублируем оба: проба не должна расходиться с боевым вызовом.
    headers["x-relay-secret"] = relay;
    headers["x-medbiohim-internal"] = relay;
  }

  const r = await timedFetch(url, {
    method: "POST",
    headers,
    body: new URLSearchParams({ scope }),
    redirect: "manual",
  });

  if (r.error) {
    if (via === "proxy") {
      return {
        via,
        verdict: "proxy_unreachable",
        text: `прокси Layero не ответил — ${networkCode(r.error)}; проверьте GIGACHAT_FALLBACK_BASE_URL`,
      };
    }
    const tls = isTlsFailure(r.error);
    const code = networkCode(r.error);
    return {
      via,
      verdict: "unreachable",
      tls,
      text: tls
        ? `Сбер недоступен напрямую — TLS: ${code}; нужен прокси Layero`
        : `Сбер недоступен напрямую — ${code}; нужен прокси Layero`,
    };
  }

  if (r.res.status === 200) {
    const payload = await r.res.json().catch(() => null);
    if (typeof payload?.access_token !== "string" || !payload.access_token) {
      return { via, verdict: "bad_response", text: "HTTP 200 без access_token в ответе OAuth" };
    }
    const minutes = tokenLifetimeMinutes(payload?.expires_at);
    const where = via === "proxy" ? " через прокси Layero" : "";
    return {
      via,
      verdict: "works",
      expiresMinutes: minutes,
      text: minutes
        ? `токен получен${where}, срок ${minutes} мин`
        : `токен получен${where}, срок неизвестен (в ответе нет expires_at)`,
    };
  }

  const detail = await errorMessage(r.res);
  const status = r.res.status;
  const suffix = detail ? `: ${detail}` : "";
  if (status === 401) {
    return via === "proxy"
      ? {
          via,
          verdict: "relay_rejected",
          text: `прокси Layero ответил 401 — проверьте GIGACHAT_RELAY_SECRET и GIGACHAT_CREDENTIALS${suffix}`,
        }
      : { via, verdict: "credentials_rejected", text: `неверные GIGACHAT_CREDENTIALS (401)${suffix}` };
  }
  if (status === 403) {
    return {
      via,
      verdict: "forbidden",
      text: `доступ запрещён (403) — проверьте GIGACHAT_SCOPE и права приложения в кабинете Сбера${suffix}`,
    };
  }
  if (status === 402) {
    return {
      via,
      verdict: "payment_required",
      text: `402 Payment Required — пакет GigaChat не оплачен или закончился${suffix}`,
    };
  }
  if (status === 429) {
    return { via, verdict: "rate_limited", text: `429 — превышен лимит запросов GigaChat, повторите позже${suffix}` };
  }
  return { via, verdict: "http_error", text: `HTTP ${status}${suffix}` };
}

async function gigachatCheck(env) {
  const credentials = String(env.GIGACHAT_CREDENTIALS ?? "").trim();
  const preIssued = String(env.GIGACHAT_ACCESS_TOKEN ?? "").trim();
  const result = {
    provider: "gigachat",
    model: configuredModel(env, "gigachat"),
    scope: String(env.GIGACHAT_SCOPE ?? "").trim() || "GIGACHAT_API_PERS",
    fallbackConfigured: Boolean(String(env.GIGACHAT_FALLBACK_BASE_URL ?? "").trim()),
    via: null,
    direct: null,
    probe: null,
  };

  if (!credentials) {
    result.probe = preIssued
      ? { verdict: "skipped", text: "GIGACHAT_ACCESS_TOKEN задан — OAuth не нужен (готовый токен живёт ~30 мин)" }
      : { verdict: "not_configured", text: "GIGACHAT_CREDENTIALS не задан" };
    return result;
  }

  const shape = gigachatCredentialsShape(credentials);
  if (!shape.ok) {
    result.probe = {
      verdict: "bad_format",
      text: `GIGACHAT_CREDENTIALS не похож на base64(client_id:client_secret): ${shape.reason}`,
    };
    return result;
  }

  let attempt = await gigachatOAuthAttempt(env, { via: "direct", url: GIGACHAT_OAUTH_URL });
  result.via = attempt.via;
  result.probe = attempt;

  // Прямой канал отпал по сети/TLS — повторяем через прокси Layero, как воркер.
  // 401/402/429 не ретраятся: это ответ Сбера, а не недоступность.
  if (attempt.verdict === "unreachable") {
    const base = String(env.GIGACHAT_FALLBACK_BASE_URL ?? "").trim();
    if (!base) {
      result.probe = { ...attempt, hint: "нужны GIGACHAT_FALLBACK_BASE_URL и GIGACHAT_RELAY_SECRET" };
      return result;
    }
    result.direct = attempt;
    attempt = await gigachatOAuthAttempt(env, { via: "proxy", url: base.replace(/\/+$/, "") + "/oauth" });
    result.via = "proxy";
    result.probe = attempt;
  }
  return result;
}

async function liveChecks(env, only = null) {
  const checks = {};
  const want = (id) => !only || only === id;
  if (want("gigachat") && isKeyPresent(env, "gigachat")) checks.gigachat = await gigachatCheck(env);
  if (want("gemini") && isKeyPresent(env, "gemini")) checks.gemini = await geminiCheck(env);
  if (want("openrouter") && isKeyPresent(env, "openrouter")) checks.openrouter = await openRouterCheck(env);
  if (want("groq") && isKeyPresent(env, "groq")) {
    checks.groq = await catalogCheck(env, "groq", "https://api.groq.com/openai/v1", {
      filter: /whisper|guard|tts|embed|distil|prompt-|playit/i,
    });
  }
  if (want("openai") && isKeyPresent(env, "openai")) {
    checks.openai = await catalogCheck(env, "openai", "https://api.openai.com/v1", {
      filter: /audio|realtime|image|transcribe/i,
    });
  }
  if (want("mistral") && isKeyPresent(env, "mistral")) {
    checks.mistral = await catalogCheck(env, "mistral", "https://api.mistral.ai/v1");
  }
  return checks;
}

/* ---------------------------------------------------------------- reports --- */

function liveVerdict(checks, id) {
  const probe = checks?.[id]?.probe;
  if (!probe || probe.verdict === "skipped") return null;
  return probe.verdict === "works";
}

function providerReason(id, status, env) {
  const meta = status.providers?.[id];
  if (!isKeyPresent(env, id)) {
    const keys = authKeys(id);
    return keys.length === 1 ? `не настроен: ${keys[0]} не задан` : `не настроен: ни один из ${keys.join(" / ")} не задан`;
  }
  // Причина из getAiProviderStatus — дословно, как в /api/v1/ai/providers.
  if (meta?.reason) return meta.reason;
  if (!meta?.configured && id === "openrouter") {
    return "OPENROUTER_MODEL не задан — /ai/providers считает провайдера ненастроенным (генерация пошла бы с openrouter/auto)";
  }
  if (!meta?.available) return "недоступен";
  return "";
}

function providerRow(id, status, env, checks) {
  const meta = status.providers?.[id] || {};
  const live = checks?.[id];
  const verdict = liveVerdict(checks, id);
  const key = isKeyPresent(env, id);
  let available = meta.available ? "да" : "нет";
  if (meta.available && verdict === false) available = "нет (проба)";
  return {
    id,
    title: TITLES[id],
    key,
    model: configuredModel(env, id),
    modelConfigured: Boolean(String(env[PROVIDER_ENV[id].modelVar] ?? "").trim()),
    configured: Boolean(meta.configured),
    available: Boolean(meta.available),
    availableLabel: available,
    working: verdict,
    // У GigaChat отказ OAuth — это и есть причина: печатаем её как есть.
    reason:
      providerReason(id, status, env) ||
      (verdict === false && live?.probe?.text ? live.probe.text : ""),
    live: live || null,
  };
}

function wrangler(name) {
  return `wrangler secret put ${name} --name medbiohim-api`;
}

function collectGaps(providers, env, checks) {
  const gaps = [];
  const region = String(env.AI_BACKEND_REGION || "ru").trim().toLowerCase();
  const proxyReady = proxyConfigured(env);

  for (const id of PROVIDER_ORDER) {
    const row = providers[id];
    if (!row) continue;
    if (!row.key) {
      const keys = authKeys(id);
      gaps.push({
        provider: id,
        code: "KEY_MISSING",
        message:
          keys.length === 1
            ? `${keys[0]} не задан — провайдер выключен`
            : `ни один из ${keys.join(" / ")} не задан — провайдер выключен (достаточно одного)`,
        commands: keys.map((name) => wrangler(name)),
      });
      continue;
    }
    if (id === "openrouter" && !row.modelConfigured) {
      gaps.push({
        provider: id,
        code: "MODEL_MISSING",
        message: "OPENROUTER_MODEL не задан — ключ есть, но /ai/providers провайдера не предложит",
        commands: [wrangler("OPENROUTER_MODEL")],
      });
    }
    if (id === "gigachat") {
      const verdict = checks?.gigachat?.probe?.verdict;
      const hasFallback = Boolean(String(env.GIGACHAT_FALLBACK_BASE_URL ?? "").trim());
      const relayCommands = [wrangler("GIGACHAT_FALLBACK_BASE_URL"), wrangler("GIGACHAT_RELAY_SECRET")];
      if (verdict === "unreachable") {
        gaps.push({
          provider: id,
          code: "REGION_BLOCKED",
          message: hasFallback
            ? "GigaChat: Сбер недоступен напрямую, и прокси Layero не ответил — проверьте GIGACHAT_FALLBACK_BASE_URL и GIGACHAT_RELAY_SECRET"
            : "GigaChat: Сбер недоступен напрямую (TLS/сеть) — нужен прокси Layero: GIGACHAT_FALLBACK_BASE_URL + GIGACHAT_RELAY_SECRET (docs/DEPLOY-LAYERO.md)",
          commands: relayCommands,
          envForWorker: { GIGACHAT_SCOPE: "GIGACHAT_API_PERS" },
        });
      } else if (verdict === "proxy_unreachable") {
        gaps.push({
          provider: id,
          code: "PROXY_DOWN",
          message: "GigaChat: прокси Layero не отвечает — проверьте адрес деплоя и GIGACHAT_FALLBACK_BASE_URL",
          commands: relayCommands,
        });
      } else if (verdict === "credentials_rejected") {
        gaps.push({
          provider: id,
          code: "BAD_CREDENTIALS",
          message:
            "GigaChat: 401 — GIGACHAT_CREDENTIALS не принят Сбером; перевыпустите base64(client_id:client_secret) в личном кабинете",
          commands: [wrangler("GIGACHAT_CREDENTIALS")],
        });
      } else if (verdict === "relay_rejected") {
        gaps.push({
          provider: id,
          code: "RELAY_REJECTED",
          message:
            "GigaChat: прокси Layero ответил 401 — проверьте GIGACHAT_RELAY_SECRET (и GIGACHAT_CREDENTIALS, если прокси пересылает Basic-заголовок)",
          commands: [wrangler("GIGACHAT_RELAY_SECRET")],
        });
      } else if (verdict === "bad_format") {
        gaps.push({
          provider: id,
          code: "BAD_CREDENTIALS",
          message: "GigaChat: GIGACHAT_CREDENTIALS не base64(client_id:client_secret) — вставьте значение из кабинета Сбера целиком",
          commands: [wrangler("GIGACHAT_CREDENTIALS")],
        });
      } else if (verdict === "forbidden") {
        gaps.push({
          provider: id,
          code: "SCOPE_FORBIDDEN",
          message: "GigaChat: 403 — проверьте GIGACHAT_SCOPE (обычно GIGACHAT_API_PERS) и права приложения",
          commands: [wrangler("GIGACHAT_SCOPE")],
        });
      } else if (verdict === "payment_required") {
        gaps.push({
          provider: id,
          code: "NO_CREDITS",
          message: "GigaChat: 402 — пакет токенов не оплачен или закончился, ключ при этом верный",
          commands: [],
        });
      } else if (verdict === "rate_limited") {
        gaps.push({
          provider: id,
          code: "RATE_LIMITED",
          message: "GigaChat: 429 — превышен лимит запросов, повторите проверку позже",
          commands: [],
        });
      }
    }
    if (id === "gemini" && region === "ru" && !proxyReady) {
      gaps.push({
        provider: id,
        code: "REGION_BLOCKED",
        message:
          "Gemini недоступен из региона backend (RU) без регионального прокси: нужен Vercel-прокси и его адрес в воркере",
        commands: [
          "vercel env add GEMINI_API_KEY production",
          "vercel env add GEMINI_VERCEL_PROXY_SECRET production",
          wrangler("GEMINI_VERCEL_PROXY_URL"),
          wrangler("GEMINI_VERCEL_PROXY_SECRET"),
        ],
        envForWorker: { GEMINI_VERCEL_PROXY_URL: "https://medbiohim.vercel.app/api/ai/gemini" },
      });
    }
    if (id === "gemini") {
      const catalogMiss = checks?.gemini?.inCatalog === false;
      const verdict = checks?.gemini?.probe?.verdict;
      if (catalogMiss || verdict === "model_unavailable") {
        gaps.push({
          provider: id,
          code: "MODEL_UNKNOWN",
          message: `GEMINI_MODEL=${row.model}: МОДЕЛИ НЕТ в каталоге или она недоступна этому ключу — выберите рабочую модель`,
          commands: [wrangler("GEMINI_MODEL")],
        });
      }
      if (verdict === "overloaded") {
        gaps.push({
          provider: id,
          code: "OVERLOADED",
          message: "Gemini: 503 — модель перегружена, повторите проверку позже (ключ и модель при этом верные)",
          commands: [],
        });
      }
    }
    if (id === "openrouter" && checks?.openrouter?.probe?.verdict === "no_credits") {
      gaps.push({
        provider: id,
        code: "NO_CREDITS",
        message: "OpenRouter: 402 Payment Required — на аккаунте нет средств, провайдер нерабочий",
        commands: [],
      });
    }
    if (id === "groq" && checks?.groq?.inCatalog === false) {
      gaps.push({
        provider: id,
        code: "MODEL_UNKNOWN",
        message: `GROQ_MODEL=${row.model}: МОДЕЛИ НЕТ в живом каталоге Groq`,
        commands: [wrangler("GROQ_MODEL")],
      });
    }
  }

  if (!PROVIDER_FILTER && !String(env.OCR_API_URL ?? "").trim()) {
    gaps.push({
      provider: "ocr",
      code: "KEY_MISSING",
      message: "OCR_API_URL не задан — распознавание фото через Xiaomi-OCR-0 выключено",
      commands: [wrangler("OCR_API_URL"), wrangler("OCR_API_KEY")],
    });
  }
  return gaps;
}

function computeFeatures(providers, env) {
  const chatIds = ["openai", "groq", "gigachat", "mistral", "openrouter", "gemini"];
  const ready = (id) => {
    const row = providers[id];
    if (!row) return false;
    if (row.working === false) return false;
    return row.available;
  };
  const chat = chatIds.filter(ready);
  const ocrUrl = String(env.OCR_API_URL ?? "").trim();
  const geminiOk = ready("gemini");
  const groqOk = ready("groq");

  const features = {
    tutor_chat: {
      title: "тьютор, генерации, проверка ответов",
      ready: chat.length > 0,
      providers: chat,
      reason: chat.length
        ? ""
        : "нет ни одного доступного чат-провайдера" +
          (providers.openrouter?.key && !providers.openrouter.available
            ? " (OpenRouter: ключ есть, но OPENROUTER_MODEL не задан)"
            : ""),
    },
    vision_photo: {
      title: "фото → текст (конспект по фото)",
      ready: geminiOk || Boolean(ocrUrl),
      providers: [geminiOk ? "gemini" : null, ocrUrl ? "ocr" : null].filter(Boolean),
      reason: geminiOk || ocrUrl ? "" : "Gemini недоступен в RU без прокси, OCR_API_URL не задан",
    },
    audio_transcribe: {
      title: "аудио → текст (Whisper, голосовые реплики)",
      ready: groqOk,
      providers: groqOk ? ["groq"] : [],
      reason: groqOk ? "" : "нужен GROQ_API_KEY: Whisper в проекте только у Groq",
    },
    ocr_gateway: {
      title: "OCR-шлюз (Мастерская)",
      ready: Boolean(ocrUrl),
      providers: ocrUrl ? ["ocr"] : [],
      reason: ocrUrl ? "" : "OCR_API_URL не задан",
    },
  };

  const missing = Object.entries(features)
    .filter(([, entry]) => !entry.ready)
    .map(([id, entry]) => ({ id, title: entry.title, reason: entry.reason }));
  return { features, missing };
}

function formatLive(checks) {
  const lines = [];
  const giga = checks.gigachat;
  if (giga) {
    const parts = [];
    if (giga.direct?.text) parts.push(`прямой канал: ${giga.direct.text}`);
    if (giga.probe?.text) {
      const alreadyProxy = /^прокси/i.test(giga.probe.text);
      parts.push(giga.via === "proxy" && !alreadyProxy ? `прокси: ${giga.probe.text}` : giga.probe.text);
    }
    lines.push(`gigachat    ${parts.join(" · ")}`);
  }
  const gemini = checks.gemini;
  if (gemini) {
    const parts = [];
    if (gemini.catalog?.status === "ok") parts.push(`каталог: ${gemini.catalog.count} моделей`);
    else if (gemini.catalog?.status === "skipped") parts.push("каталог: пропущен (прокси)");
    else if (gemini.catalog?.status === "network_error") parts.push(`каталог: ${gemini.catalog.detail}`);
    else parts.push(`каталог: HTTP ${String(gemini.catalog?.status || "").replace("http_", "")}`);

    if (gemini.inCatalog === true) parts.push(`модель есть: ${gemini.model}`);
    else if (gemini.inCatalog === false) parts.push(`МОДЕЛИ НЕТ: ${gemini.model}`);
    else if (gemini.catalog?.status === "skipped") parts.push(`${gemini.model}: сверка с каталогом невозможна`);

    if (gemini.probe) parts.push(`проба «2+2?»: ${gemini.probe.text}`);
    lines.push(`gemini      ${parts.join(" · ")}`);
  }
  const openrouter = checks.openrouter;
  if (openrouter) {
    const parts = [];
    if (openrouter.catalog?.status === "ok") parts.push(`каталог: ${openrouter.catalog.count} моделей`);
    else if (openrouter.catalog?.status === "network_error") parts.push(`каталог: ${openrouter.catalog.detail}`);
    else parts.push(`каталог: HTTP ${String(openrouter.catalog?.status || "").replace("http_", "")}`);
    if (!openrouter.model) parts.push("OPENROUTER_MODEL не задан → в пробе openrouter/auto");
    else if (openrouter.inCatalog === true) parts.push(`модель есть: ${openrouter.model}`);
    else if (openrouter.inCatalog === false) parts.push(`МОДЕЛИ НЕТ: ${openrouter.model}`);
    if (openrouter.probe) parts.push(`проба: ${openrouter.probe.text}`);
    lines.push(`openrouter  ${parts.join(" · ")}`);
  }
  for (const id of ["groq", "openai", "mistral"]) {
    const check = checks[id];
    if (!check) continue;
    const parts = [];
    if (check.catalog?.status === "ok") parts.push(`каталог: ${check.catalog.count} моделей`);
    else if (check.catalog?.status === "network_error") parts.push(`каталог: ${check.catalog.detail}`);
    else parts.push(`каталог: HTTP ${String(check.catalog?.status || "").replace("http_", "")}`);
    if (check.inCatalog === true) parts.push(`модель есть: ${check.model}`);
    else if (check.inCatalog === false) parts.push(`МОДЕЛИ НЕТ: ${check.model}`);
    lines.push(`${id.padEnd(11)} ${parts.join(" · ")}`);
  }
  return lines;
}

function pad(text, width) {
  const value = String(text ?? "");
  if (value.length >= width) return value + " ";
  return value + " ".repeat(width - value.length);
}

function renderText(report) {
  const out = [];
  out.push("MEDBIOHIM · аудит ИИ-провайдеров");
  out.push("");
  const sources = report.sources
    .map((s) => {
      if (s.file === "process.env") return `process.env: ${s.aiKeys} переменных`;
      if (s.skipped) return `${s.file}: пропущен (--env-only)`;
      return s.exists ? `${s.file}: ${s.aiKeys} ИИ-переменных` : `${s.file}: нет`;
    })
    .join(" · ");
  const keyNames = PROVIDER_ORDER.filter((id) => report.providers[id]?.key).map((id) => TITLES[id]);
  out.push(`Регион backend: ${report.region}   AI_CHAT_PRIMARY_PROVIDER: ${report.default}   Источники: ${sources}`);
  out.push(keyNames.length ? `Ключи найдены: ${keyNames.join(", ")}` : "Ключи ИИ не найдены: ни один провайдер не включён");
  if (report.providerFilter) {
    out.push(`Фильтр: только ${TITLES[report.providerFilter]} (--provider=${report.providerFilter})`);
  }
  out.push("");
  out.push([pad("провайдер", 11), pad("ключ", 6), pad("модель", 30), pad("доступен", 12), "причина"].join(" "));
  out.push(
    "-".repeat(11) + " " + "-".repeat(6) + " " + "-".repeat(30) + " " + "-".repeat(12) + " " + "-".repeat(40),
  );
  for (const id of PROVIDER_ORDER) {
    const row = report.providers[id];
    if (!row) continue;
    out.push(
      [
        pad(row.title, 11),
        pad(row.key ? "есть" : "нет", 6),
        pad(row.model, 30),
        pad(row.availableLabel, 12),
        row.reason || "—",
      ].join(" "),
    );
  }
  out.push("");
  out.push("Живая проверка моделей");
  if (!report.liveText.length) out.push("  нет ключей для живых проб");
  for (const line of report.liveText) out.push("  " + line);
  out.push("");
  out.push("ИИ-фичи");
  if (report.providerFilter) {
    out.push("  не рассчитываются при --provider: запустите без флага для матрицы всех фич");
  } else {
    for (const feature of Object.values(report.features)) {
      out.push(
        `  ${feature.ready ? "OK  " : "НЕТ "} ${pad(feature.title, 42)} ${feature.ready ? feature.providers.join(", ") : feature.reason}`,
      );
    }
  }
  out.push("");
  out.push("Что включить (значения не печатаются)");
  if (!report.gaps.length) {
    out.push(
      report.providerFilter
        ? `  для ${TITLES[report.providerFilter]} недостающих настроек нет`
        : "  всё настроено — недостающих ключей нет",
    );
  } else {
    for (const gap of report.gaps) {
      out.push(`  · ${gap.message}`);
      for (const command of gap.commands) out.push(`      ${command}`);
      for (const [name, value] of Object.entries(gap.envForWorker || {})) {
        out.push(`      ${name}=${value}   # значение для wrangler secret put ${name}`);
      }
    }
  }
  out.push("");
  if (report.warnings.length) {
    out.push("Предупреждения");
    for (const warning of report.warnings) out.push(`  ! ${warning}`);
    out.push("");
  }
  if (report.providerFilter) {
    const row = report.providers[report.providerFilter];
    out.push(
      report.ok
        ? `Итог: ${row.title} — доступен.`
        : `Итог: ${row.title} — не работает (причина выше, --strict даст exit 1).`,
    );
  } else {
    out.push(
      report.featuresReady
        ? "Итог: каждая ИИ-фича покрыта хотя бы одним провайдером."
        : `Итог: фич без провайдера — ${report.missing.length} (--strict даст exit 1).`,
    );
  }
  return out.join("\n");
}

/* ------------------------------------------------------------------- main --- */

async function main() {
  const { env, keySource, sources } = loadEnv();
  const redact = makeRedactor(env);

  let getAiProviderStatus;
  try {
    const aiChatModule = await import(pathToFileURL(AI_CHAT_PATH).href);
    getAiProviderStatus = aiChatModule.getAiProviderStatus;
  } catch (error) {
    process.stderr.write(`не удалось импортировать ${AI_CHAT_PATH}: ${error?.message || error}\n`);
    process.exit(2);
  }

  const status = getAiProviderStatus(env);
  const selected = PROVIDER_FILTER ? [PROVIDER_FILTER] : PROVIDER_ORDER;
  let checks = {};
  if (!NO_LIVE) {
    try {
      checks = await liveChecks(env, PROVIDER_FILTER);
    } catch (error) {
      checks = {};
      process.stderr.write(`живые пробы не выполнены: ${error?.message || error}\n`);
    }
  }

  const providers = {};
  for (const id of selected) providers[id] = providerRow(id, status, env, checks);

  const gaps = collectGaps(providers, env, checks);
  // Фичи считаются только по полной матрице: при --provider это была бы ложь.
  const { features, missing } = PROVIDER_FILTER ? { features: {}, missing: [] } : computeFeatures(providers, env);
  const warnings = [];
  if (checks.openrouter?.probe?.verdict === "no_credits") {
    warnings.push("OpenRouter: 402 Payment Required — на аккаунте нет средств. Ключ есть, но провайдер не отвечает.");
  }
  if (checks.gemini?.probe?.verdict === "works" && !providers.gemini.available && !proxyConfigured(env)) {
    warnings.push(
      "Gemini: прямой вызов с этой машины проходит, но /ai/providers блокирует его в регионе RU без прокси — воркеру нужен GEMINI_VERCEL_PROXY_URL и GEMINI_VERCEL_PROXY_SECRET.",
    );
  }
  if (checks.gemini?.probe?.verdict === "network_error" && !proxyConfigured(env)) {
    warnings.push("Gemini: прямой вызов не прошёл из этой сети — из RU нужен Vercel-прокси (GEMINI_VERCEL_PROXY_URL/SECRET).");
  }
  if (checks.gigachat?.probe?.verdict === "works" && checks.gigachat?.via === "proxy") {
    warnings.push(
      "GigaChat: прямой канал до Сбера не работает, токен получен через прокси Layero — воркер пойдёт тем же резервным путём.",
    );
  }

  const report = {
    region: String(status.region || "ru"),
    default: status.default,
    sources: sources.filter((source) => source.file !== "process.env" || source.aiKeys > 0),
    providerFilter: PROVIDER_FILTER || null,
    providers,
    modelSources: Object.fromEntries(
      PROVIDER_ORDER.filter((id) => providers[id]?.modelConfigured).map((id) => [
        PROVIDER_ENV[id].modelVar,
        keySource[PROVIDER_ENV[id].modelVar] || null,
      ]),
    ),
    features,
    missing,
    featuresReady: PROVIDER_FILTER ? null : missing.length === 0,
    gaps,
    warnings,
    ok: PROVIDER_FILTER
      ? Boolean(providers[PROVIDER_FILTER]?.available && providers[PROVIDER_FILTER]?.working !== false)
      : missing.length === 0,
    strict: STRICT,
  };

  const liveText = NO_LIVE ? ["живые пробы отключены (--no-live)"] : formatLive(checks);

  if (WANT_JSON) {
    const payload = { generatedBy: "tools/ai/check_providers.mjs", ...report };
    process.stdout.write(redact(JSON.stringify(payload, null, 2)) + "\n");
  } else {
    process.stdout.write(redact(renderText({ ...report, liveText })) + "\n");
  }

  if (STRICT && !report.ok) process.exitCode = 1;
}

main().catch((error) => {
  process.stderr.write(`аудит упал: ${error?.stack || error}\n`);
  process.exitCode = 2;
});
