#!/usr/bin/env node
/**
 * Пак 28 / У-609: живая проверка Google- и Telegram-линковки аккаунтов после деплоя.
 *
 * Что проверяет:
 *   1) статически: маршруты /settings/identities/link|unlink и
 *      /settings/telegram/status|link-start|unlink под requireAuth; логику
 *      привязки Google (GoTrue /auth/v1/user/identities/authorize через GET,
 *      разрешённые redirect_to, коды ошибок), Telegram (RPC-токен, ссылка
 *      t.me/<bot>?start=link_…, срок 600 с, отвязка), каталог провайдеров
 *      и кнопки в «Настройках»;
 *   2) живьём read-only: гость получает 401 на всех пяти эндпоинтах,
 *      /auth/telegram/config отдаёт бота; QA-сессия читает /settings/account
 *      (identities + providers_available) и /settings/telegram/status,
 *      start Google-привязки отдаёт URL согласия Google (аккаунт не меняется),
 *      неверный провайдер и недопустимый redirect_to отбиваются 400;
 *   3) честно пишет SKIP на завершение OAuth в браузере, вход через Telegram
 *      и POST telegram/link-start (создаёт токен-строку в прод-БД).
 *
 * Запуск:
 *   node tools/ops/identity-link-check.mjs
 *   node tools/ops/identity-link-check.mjs --strict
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
const PROD = String(ENV.IDENTITY_PROD_ORIGIN || "https://medbiohim.vercel.app").replace(/\/+$/, "");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok === "skip" ? "○" : ok ? "✔" : "✖"} ${name} — ${detail}`);
}
function read(rel) {
  const file = path.join(ROOT, rel);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

console.log("== У-609. Google- и Telegram-линковка: статическая проверка ==\n");

const identityRoutes = read("workers/api/src/routes/settings/02-identities.ts");
check(
  "маршруты identities: link и unlink под requireAuth",
  /settings\.post\("\/identities\/link",\s*requireAuth/.test(identityRoutes) &&
    /settings\.post\("\/identities\/unlink",\s*requireAuth/.test(identityRoutes),
  "POST /settings/identities/link|unlink → requireAuth",
);

const telegramRoutes = read("workers/api/src/routes/settings/03-telegram.ts");
check(
  "маршруты Telegram: status, link-start, unlink под requireAuth",
  /settings\.get\("\/telegram\/status",\s*requireAuth/.test(telegramRoutes) &&
    /settings\.post\("\/telegram\/link-start",\s*requireAuth/.test(telegramRoutes) &&
    /settings\.post\("\/telegram\/unlink",\s*requireAuth/.test(telegramRoutes),
  "GET /settings/telegram/status; POST /settings/telegram/link-start|unlink",
);

const identities = read("workers/api/src/routes/settings/identities.ts");
check(
  "Google: разрешён только провайдер google, redirect_to проверяется",
  /allowedProviders = new Set\(\["google"\]\)/.test(identities) &&
    /resolveLinkRedirect\(/.test(identities) &&
    /Недопустимый адрес возврата/.test(identities),
  "400 VALIDATION_ERROR на чужой провайдер и на чужой адрес возврата",
);
check(
  "Google: привязка через GET GoTrue /auth/v1/user/identities/authorize",
  /identityAuthorizeUrl\(c\.env\.SUPABASE_URL,\s*provider,\s*redirectTo\)/.test(identities) &&
    /method:\s*"GET"/.test(identities) &&
    /return c\.json\(ok\(\{ url, provider, mode: "link" \}, rid\)\)/.test(identities),
  "возвращает { url, provider: \"google\", mode: \"link\" } — браузер уходит на согласие",
);
check(
  "Google: коды ошибок — ALREADY_LINKED 409 / LINK_DISABLED 503 / LINK_FAILED 502",
  /IDENTITY_ALREADY_LINKED/.test(identities) &&
    /IDENTITY_LINK_DISABLED/.test(identities) &&
    /IDENTITY_LINK_FAILED/.test(identities) &&
    /reason\.includes\("already"\) && reason\.includes\("link"\)/.test(identities) &&
    /reason\.includes\("manual linking"\)/.test(identities),
  "разбор ответа Supabase («Manual linking is disabled» → 503)",
);
check(
  "отвязка: DELETE /auth/v1/user/identities/:id и запрет отвязать последний способ",
  /method:\s*"DELETE"/.test(identities) &&
    /identities\.length <= 1/.test(identities) &&
    /LAST_IDENTITY/.test(identities),
  "409 LAST_IDENTITY, если способ входа единственный",
);

const linkRedirect = read("workers/api/src/lib/link-redirect.ts");
check(
  "возврат после привязки: /auth/callback?linked=google, только https или localhost",
  /\/auth\/callback\?linked=google/.test(linkRedirect) &&
    /requested\.protocol !== "https:"/.test(linkRedirect) &&
    /configured\.some/.test(linkRedirect),
  "resolveLinkRedirect: CORS_ORIGINS + APP_ORIGIN, localhost-порты для разработки",
);

const telegram = read("workers/api/src/routes/settings/telegram.ts");
check(
  "Telegram: статус через RPC get_my_telegram_account",
  /supabase\.rpc\("get_my_telegram_account"\)/.test(telegram) && /linked:\s*result\.linked === true/.test(telegram),
  "GET /settings/telegram/status → { linked, account }",
);
check(
  "Telegram: link-start — SHA-256 хэш токена, RPC create_my_telegram_link_token, t.me/link_…",
  /crypto\.subtle\.digest\("SHA-256"/.test(telegram) &&
    /supabase\.rpc\("create_my_telegram_link_token",\s*\{ p_token_hash: tokenHash \}\)/.test(telegram) &&
    /https:\/\/t\.me\/\$\{encodeURIComponent\(bot\)\}\?start=link_/.test(telegram) &&
    /expires_in_seconds:\s*600/.test(telegram) &&
    /status === "rate_limited"/.test(telegram),
  "ссылка t.me/<bot>?start=link_<token>, срок 600 с, 429 RATE_LIMITED",
);
check(
  "Telegram: unlink через RPC unlink_my_telegram_account",
  /supabase\.rpc\("unlink_my_telegram_account"\)/.test(telegram) && /unlinked:\s*result\.unlinked === true/.test(telegram),
  "POST /settings/telegram/unlink → { unlinked }",
);

const shared = read("workers/api/src/routes/settings/shared.ts");
check(
  "каталог провайдеров: почта / google (linkable) / custom:telegram (подтверждение в боте)",
  /ALLOWED_IDENTITY_PROVIDERS = new Set\(\["email", "google", "custom:telegram"\]\)/.test(shared) &&
    /\{ id: "google", label: "Google", region: "global", enabled: true, linkable: true \}/.test(shared) &&
    /\{ id: "custom:telegram", label: "Telegram", region: "global", enabled: true, linkable: false \}/.test(shared),
  "providers_available в /settings/account: google linkable=true, telegram linkable=false",
);

const endpoints = read("src/lib/endpoints.ts");
check(
  "пути в реестре endpoints.settings",
  /identitiesLink:\s*\(\): string => "\/settings\/identities\/link"/.test(endpoints) &&
    /identitiesUnlink:\s*\(\): string => "\/settings\/identities\/unlink"/.test(endpoints) &&
    /telegramLinkStart:\s*\(\): string => "\/settings\/telegram\/link-start"/.test(endpoints) &&
    /telegramStatus:\s*\(\): string => "\/settings\/telegram\/status"/.test(endpoints) &&
    /telegramUnlink:\s*\(\): string => "\/settings\/telegram\/unlink"/.test(endpoints),
  "settings.identitiesLink / identitiesUnlink / telegramLinkStart / telegramStatus / telegramUnlink",
);

const settingsPage = read("src/app/settings/page.tsx");
check(
  "UI настроек: карточки «Способы входа» и «Telegram»",
  /<LoginMethodsCard/.test(settingsPage) && /<TelegramCard/.test(settingsPage),
  "src/app/settings/page.tsx: LoginMethodsCard + TelegramCard",
);

const settingsHook = read("src/components/settings/useSettingsData.ts");
check(
  "UI: кнопка «Привязать Google» зовёт startLinkIdentity с возвратом на /auth/callback",
  /startLinkIdentity\(provider,\s*`\$\{origin\}\/auth\/callback\?linked=google`\)/.test(settingsHook) &&
    /IDENTITY_ALREADY_LINKED/.test(settingsHook) &&
    /Google привязан\./.test(settingsHook),
  "useSettingsData.ts: onLink → startLinkIdentity → window.location.href = url; возврат проверяет identities",
);
check(
  "UI: Telegram — опрос статуса раз в 3 секунды в видимой вкладке, ссылка истекает",
  /useVisibleInterval\(\(\) => telegramTick\.current\(\), telegramPolling \? 3000 : null\)/.test(settingsHook) &&
    /Ссылка на привязку истекла/.test(settingsHook) &&
    /Telegram привязан\./.test(settingsHook),
  "useSettingsData.ts: useVisibleInterval(…, telegramPolling ? 3000 : null); истёк -> «Ссылка на привязку истекла»; linked -> «Telegram привязан.»",
);

const loginMethods = read("src/components/auth/LoginMethodsPanel.tsx");
check(
  "вход: Telegram-виджет и пояснение про привязку Telegram в настройках",
  /telegram-login-container/.test(loginMethods) && /привязать Telegram в настройках|привяжите Telegram/.test(loginMethods),
  "LoginMethodsPanel.tsx: контейнер виджета + подсказка про привязку",
);

const authTelegram = read("workers/api/src/routes/auth/02-telegram.ts");
check(
  "вход через Telegram: webapp / widget / config",
  /auth\.post\("\/telegram\/webapp"/.test(authTelegram) &&
    /auth\.post\("\/telegram\/widget"/.test(authTelegram) &&
    /auth\.get\("\/telegram\/config"/.test(authTelegram),
  "POST /auth/telegram/webapp|widget, GET /auth/telegram/config",
);

console.log("\n== Живые проверки (read-only) ==\n");

async function req(pathname, { method = "GET", token = "", body } = {}) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(BASE + pathname, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try {
    json = await response.json();
  } catch {
    /* не JSON */
  }
  return { status: response.status, json };
}

for (const [label, pathname, method, body] of [
  ["POST /settings/identities/link", "/settings/identities/link", "POST", { provider: "google" }],
  ["POST /settings/identities/unlink", "/settings/identities/unlink", "POST", { identity_id: "x" }],
  ["GET /settings/telegram/status", "/settings/telegram/status", "GET", undefined],
  ["POST /settings/telegram/link-start", "/settings/telegram/link-start", "POST", {}],
  ["POST /settings/telegram/unlink", "/settings/telegram/unlink", "POST", {}],
]) {
  const r = await req(pathname, { method, body });
  check(`гость ${label} → 401`, r.status === 401, `HTTP ${r.status}`);
}

const telegramConfig = await req("/auth/telegram/config");
check(
  "гость GET /auth/telegram/config → 200, bot_username",
  telegramConfig.status === 200 && typeof telegramConfig.json?.data?.bot_username === "string",
  `HTTP ${telegramConfig.status}, бот: @${telegramConfig.json?.data?.bot_username ?? "—"}`,
);

const email = ENV.TEST_USER_EMAIL || ENV.SMOKE_EMAIL;
const password = ENV.TEST_USER_PASSWORD || ENV.SMOKE_PASSWORD;
let session = null;
if (email && password) {
  const login = await req("/auth/login", { method: "POST", body: { email, password } });
  const token = login.json?.data?.access_token || login.json?.data?.session?.access_token || "";
  if (login.status === 200 && token) {
    session = { token };
    check("вход QA-сессии", true, "HTTP 200");
  } else {
    check("вход QA-сессии", false, `HTTP ${login.status} (${login.json?.error?.code ?? "нет кода"})`);
  }
} else {
  check("вход QA-сессии", "skip", "нет TEST_USER_EMAIL/PASSWORD в окружении");
}

if (session) {
  const account = await req("/settings/account", { token: session.token });
  const data = account.json?.data || {};
  const identitiesList = (data.identities || []).map((item) => item.provider).join(",") || "—";
  const providers = (data.providers_available || [])
    .map((item) => `${item.id}${item.linkable ? ":linkable" : ""}`)
    .join(", ");
  check(
    "/settings/account → 200, identities и providers_available",
    account.status === 200 && Array.isArray(data.identities) && Array.isArray(data.providers_available),
    `HTTP ${account.status}; identities: ${identitiesList}; providers: ${providers}`,
  );
  const googleProvider = (data.providers_available || []).find((item) => item.id === "google");
  check(
    "каталог отдаёт google как linkable",
    Boolean(googleProvider?.linkable),
    `google.linkable=${googleProvider?.linkable}`,
  );

  const status = await req("/settings/telegram/status", { token: session.token });
  check(
    "GET /settings/telegram/status → 200, { linked }",
    status.status === 200 && typeof status.json?.data?.linked === "boolean",
    `HTTP ${status.status}, linked=${status.json?.data?.linked}`,
  );

  const googleAlready = (data.identities || []).some((item) => item.provider === "google");
  const linkStart = await req("/settings/identities/link", {
    method: "POST",
    token: session.token,
    body: { provider: "google", redirect_to: `${PROD}/auth/callback?linked=google` },
  });
  if (linkStart.status === 200 && linkStart.json?.data?.url) {
    let host = "";
    let redirectHost = "";
    try {
      const url = new URL(linkStart.json.data.url);
      host = url.host;
      const back = url.searchParams.get("redirect_to");
      if (back) redirectHost = new URL(back).host;
    } catch {
      /* не разобрали URL */
    }
    check(
      "POST /settings/identities/link (google) → 200 и URL согласия Google",
      /google\.com$/.test(host) || host.includes("accounts.google"),
      `HTTP 200, host=${host || "—"}, redirect_to→${redirectHost || "—"} (аккаунт не меняется, пока пользователь не подтвердит)`,
    );
  } else if (linkStart.status === 409 && linkStart.json?.error?.code === "IDENTITY_ALREADY_LINKED") {
    check(
      "POST /settings/identities/link (google) → 409 IDENTITY_ALREADY_LINKED",
      true,
      `Google уже привязан (было до проверки: ${googleAlready ? "да" : "нет"}); ожидаемый код 409`,
    );
  } else if (linkStart.status === 503 && linkStart.json?.error?.code === "IDENTITY_LINK_DISABLED") {
    check(
      "POST /settings/identities/link (google) → 503 IDENTITY_LINK_DISABLED",
      false,
      "на сервере Supabase не включена привязка второго способа входа (Manual linking) — это дефект настройки, не кода",
    );
  } else {
    check(
      "POST /settings/identities/link (google)",
      false,
      `HTTP ${linkStart.status} ${linkStart.json?.error?.code || ""} «${linkStart.json?.error?.message || ""}»`,
    );
  }

  const badProvider = await req("/settings/identities/link", {
    method: "POST",
    token: session.token,
    body: { provider: "github" },
  });
  check(
    "POST /settings/identities/link (github) → 400 VALIDATION_ERROR",
    badProvider.status === 400 && badProvider.json?.error?.code === "VALIDATION_ERROR",
    `HTTP ${badProvider.status} ${badProvider.json?.error?.code || ""}`,
  );

  const badRedirect = await req("/settings/identities/link", {
    method: "POST",
    token: session.token,
    body: { provider: "google", redirect_to: "https://evil.example.com/cb" },
  });
  check(
    "POST /settings/identities/link с чужим redirect_to → 400",
    badRedirect.status === 400 && badRedirect.json?.error?.code === "VALIDATION_ERROR",
    `HTTP ${badRedirect.status} ${badRedirect.json?.error?.code || ""}`,
  );

  check(
    "POST /settings/telegram/link-start",
    "skip",
    "живьём не выполнялся: RPC create_my_telegram_link_token создаёт строку-токен в прод-БД; " +
      "статически токен хэшируется SHA-256, ссылка t.me/<bot>?start=link_…, срок 600 с",
  );
}

check(
  "завершение Google OAuth и подтверждение в Telegram-боте",
    "skip",
    "ручной шаг в браузере: «Привязать Google» → согласие Google → возврат /auth/callback?linked=google → «Google привязан»; " +
      "«Привязать через @MEDBIOCHIM_bot» → /start link_… в Telegram → статус linked=true в /settings",
);

const failed = results.filter((row) => row.ok === false);
const skipped = results.filter((row) => row.ok === "skip");
console.log(
  `\nИтог У-609: ✔ ${results.filter((row) => row.ok === true).length}, ✖ ${failed.length}, ○ ${skipped.length}` +
    (failed.length ? `; FAIL: ${failed.map((row) => row.name).join("; ")}` : ""),
);
process.exit(STRICT && failed.length ? 1 : 0);
