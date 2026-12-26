#!/usr/bin/env node
/**
 * Пак 32 / У-607: «Добавить GROQ_API_KEY в секреты воркера — проверить, что
 * есть/чего нет (без вывода секретов)».
 *
 * Что делает:
 *   1) статически проверяет, что воркер действительно читает GROQ_API_KEY:
 *      env.ts, workers/api/src/lib/legacy-ports/ai-chat.js (провайдер groq),
 *      workers/api/src/routes/ai/helpers/media.ts (честный 503 без ключа);
 *      что ключ НЕ лежит в wrangler.toml [vars] и в репозитории;
 *   2) смотрит наличие имени GROQ_API_KEY в локальных .env.local / .dev.vars /
 *      process.env — только факт наличия, значение не печатается никогда;
 *   3) живьём (read-only GET): гость → 401; QA-сессия (TEST_USER_EMAIL /
 *      TEST_USER_PASSWORD из .env.local) → GET /ai/providers — у провайдера
 *      groq видно configured (секрет привязан к воркеру) и available
 *      (не помечен degraded), модель и провайдер по умолчанию.
 *
 * Ничего не пишет в БД и не вызывает /ai/diagnostics (там живые LLM-запросы
 * и запись ai_events). Секреты не выводятся: только имена переменных,
 * булевы статусы и имена моделей.
 *
 * Запуск:
 *   node tools/ops/u607-groq-secret-check.mjs
 *   node tools/ops/u607-groq-secret-check.mjs --strict   # код 1 при FAIL
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  "../..",
);
const STRICT = process.argv.includes("--strict");

function loadEnv() {
  const file = path.join(ROOT, ".env.local");
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const index = line.indexOf("=");
    out[line.slice(0, index).trim()] = line
      .slice(index + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
  }
  return out;
}
const ENV = { ...loadEnv(), ...process.env };
const BASE = String(
  ENV.CLOUDFLARE_API_ORIGIN || "https://medbiohim-api.ryazansevegor.workers.dev/api/v1",
).replace(/\/+$/, "");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok === "skip" ? "○" : ok ? "✔" : "✖"} ${name} — ${detail}`);
}
function read(rel) {
  const file = path.join(ROOT, rel);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

console.log("== У-607. GROQ_API_KEY в секретах воркера: статическая проверка ==\n");

const envTs = read("workers/api/src/env.ts");
check(
  "env.ts объявляет GROQ_API_KEY в типе Env",
  /GROQ_API_KEY\?:\s*string/.test(envTs),
  "workers/api/src/env.ts: GROQ_API_KEY?: string (необязателен — без него воркер стартует)",
);

const aiChat = read("workers/api/src/lib/legacy-ports/ai-chat.js");
check(
  "ai-chat.js регистрирует провайдер groq и читает env.GROQ_API_KEY",
  /add\(\s*"groq",\s*env\.GROQ_API_KEY/.test(aiChat),
  'add("groq", env.GROQ_API_KEY, "https://api.groq.com/openai/v1", env.GROQ_MODEL || "openai/gpt-oss-20b")',
);
check(
  "groq — провайдер по умолчанию, пока не задан AI_CHAT_PRIMARY_PROVIDER",
  /AI_CHAT_PRIMARY_PROVIDER\s*\|\|\s*"groq"/.test(aiChat),
  'getAiProviderStatus: default = AI_CHAT_PRIMARY_PROVIDER || "groq"',
);

const mediaTs = read("workers/api/src/routes/ai/helpers/media.ts");
check(
  "без GROQ_API_KEY расшифровка аудио отвечает честным 503 AUDIO_NOT_CONFIGURED",
  /if\s*\(!key\)/.test(mediaTs) && /AUDIO_NOT_CONFIGURED/.test(mediaTs),
  "media.ts: key пуст → { code: \"AUDIO_NOT_CONFIGURED\" } (не 500)",
);

const wrangler = read("workers/api/wrangler.toml");
const inVars = /^\s*GROQ_API_KEY\s*=/m.test(wrangler);
check(
  "ключ не лежит в wrangler.toml [vars] (только секрет воркера)",
  !inVars,
  inVars
    ? "НАЙДЕН в wrangler.toml — это дефект: секрет не должен быть в файле"
    : "в wrangler.toml значения GROQ_API_KEY нет",
);

// Только факт наличия имени — значения не читаются и не печатаются.
const localSources = [
  [".env.local", Boolean(ENV.__localHasGroq ?? (read(".env.local").match(/^GROQ_API_KEY=/m)))],
  ["workers/api/.dev.vars", Boolean(read("workers/api/.dev.vars").match(/^GROQ_API_KEY=/m))],
  ["process.env", Boolean(process.env.GROQ_API_KEY)],
];
const localPresent = localSources.filter(([, has]) => has).map(([name]) => name);
check(
  "локальные файлы и process.env (значение не выводится)",
  true,
  localPresent.length
    ? `имя GROQ_API_KEY задано в: ${localPresent.join(", ")}`
    : "GROQ_API_KEY локально не задан (.env.local, .dev.vars, process.env) — секрет живёт только в воркере",
);

const aiSetup = read("docs/AI-SETUP.md");
check(
  "инструкция добавления: wrangler secret put GROQ_API_KEY --name medbiohim-api",
  /wrangler secret put GROQ_API_KEY --name medbiohim-api/.test(aiSetup),
  "docs/AI-SETUP.md, раздел «Порядок включения»",
);

console.log("\n== Живые проверки (read-only GET) ==\n");

async function req(pathname, { method = "GET", token = "", body } = {}) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(BASE + pathname, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  let json = null;
  try {
    json = await response.json();
  } catch {
    /* не JSON */
  }
  return { status: response.status, json };
}

async function login(email, password) {
  if (!email || !password) return null;
  const r = await req("/auth/login", { method: "POST", body: { email, password } });
  if (r.status !== 200) {
    check("вход QA-сессии", false, `HTTP ${r.status} (${r.json?.error?.code ?? "нет кода"})`);
    return null;
  }
  const token = r.json?.data?.access_token || r.json?.data?.session?.access_token || "";
  if (!token) {
    check("вход QA-сессии", false, "200 без access_token");
    return null;
  }
  check("вход QA-сессии", true, "200, токен получен (не выводится)");
  return { token };
}

const guest = await req("/ai/providers");
check(
  "гость GET /ai/providers → 401",
  guest.status === 401,
  `HTTP ${guest.status}`,
);

const session = await login(
  ENV.TEST_USER_EMAIL || ENV.SMOKE_EMAIL,
  ENV.TEST_USER_PASSWORD || ENV.SMOKE_PASSWORD,
);
if (!session) {
  check(
    "живая проверка статуса groq",
    "skip",
    "нет QA-сессии: задайте TEST_USER_EMAIL/TEST_USER_PASSWORD и повторите",
  );
} else {
  const providers = await req("/ai/providers", { token: session.token });
  const data = providers.json?.data ?? {};
  const groq = data.providers?.groq;
  check(
    "GET /ai/providers → 200, есть запись groq",
    providers.status === 200 && Boolean(groq),
    `HTTP ${providers.status}, провайдеры: ${Object.keys(data.providers ?? {}).join(", ") || "—"}`,
  );
  if (groq) {
    check(
      "GROQ_API_KEY привязан к воркеру medbiohim-api (configured=true)",
      groq.configured === true,
      groq.configured === true
        ? `configured=true, model=${groq.model || "—"} — секрет присутствует (значение не читалось)`
        : `configured=false — в секретах воркера ключа нет; добавить: wrangler secret put GROQ_API_KEY --name medbiohim-api`,
    );
    check(
      "провайдер groq не помечен недоступным (available=true)",
      groq.available === true,
      `available=${groq.available}, model=${groq.model || "—"}${
        groq.reason ? `, reason=${groq.reason}` : ""
      }`,
    );
    check(
      "провайдер по умолчанию",
      Boolean(data.default),
      `default=${data.default || "—"}`,
    );
  }
  check(
    "живой /ai/diagnostics (LLM-запрос и запись ai_events)",
    "skip",
    "не вызывался намеренно: пишет ai_events и тратит токены; для проверки наличия секрета достаточно configured из /ai/providers",
  );
}

const failed = results.filter((row) => row.ok === false);
const skipped = results.filter((row) => row.ok === "skip");
console.log(
  `\nИтог У-607: ✔ ${results.filter((row) => row.ok === true).length}, ✖ ${failed.length}, ○ ${skipped.length}` +
    (failed.length ? `; FAIL: ${failed.map((row) => row.name).join("; ")}` : ""),
);
process.exit(STRICT && failed.length ? 1 : 0);
