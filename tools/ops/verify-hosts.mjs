// verify-hosts.mjs — проверка хостов MEDBIOHIM (пак 18, задачи 117–121).
//
// Запуск: node tools/ops/verify-hosts.mjs
//         node tools/ops/verify-hosts.mjs --json   (машинный вывод)
//
// Проверяет для каждого хоста (Vercel + Layero):
//   GET /                  — заголовок версии X-Medbiohim-Build
//   GET /api/v1/health     — 200 + revision API
//   GET /api/v1/subjects   — 401 (гость не проходит)
//   GET /api/v1/auth/me    — 401
//   POST /api/v1/auth/login (фейковые данные) — 401 INVALID_CREDENTIALS
// И оба Cloudflare Worker'а:
//   medbiohim-api.ryazansevegor.workers.dev/health      — 200 ok
//   medbiohim-telegram.ryazansevegor.workers.dev/health — 200 ok configured
//
// Layero известен 503 «backend_starting» на холодном старте — каждая попытка
// ретраится до --retries раз с паузой. Ничего не деплоит, только читает.
// Код возврата 1, если хоть одна проверка не сошлась.

const arg = (name, fallback) => {
  const flag = `--${name}=`;
  const found = process.argv.find((v) => v.startsWith(flag));
  if (found) return found.slice(flag.length);
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
  return fallback;
};

const HOSTS = [
  { name: "Vercel", base: "https://medbiohim.vercel.app" },
  { name: "Layero", base: "https://medbiohim.layero.app" },
];
const WORKERS = [
  { name: "api", url: "https://medbiohim-api.ryazansevegor.workers.dev/health" },
  { name: "telegram", url: "https://medbiohim-telegram.ryazansevegor.workers.dev/health" },
];

const timeoutMs = Number(arg("timeout", "20000"));
const retries = Number(arg("retries", "4"));
const retryDelayMs = Number(arg("retry-delay", "4000"));
const asJson = process.argv.includes("--json");

async function fetchOne(url, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const response = await fetch(url, { ...init, signal: controller.signal, redirect: "manual" });
    let body = "";
    try {
      body = (await response.text()).slice(0, 300);
    } catch {}
    return { status: response.status, headers: response.headers, body, ms: Date.now() - started };
  } catch (error) {
    return { status: "ERR", headers: new Headers(), body: "", ms: Date.now() - started, error: String(error).slice(0, 120) };
  } finally {
    clearTimeout(timer);
  }
}

/** Ретраи только на 503 backend_starting (холодный старт Layero). */
async function fetchWithRetry(url, init = {}) {
  let last = null;
  for (let attempt = 1; attempt <= retries; attempt++) {
    last = await fetchOne(url, init);
    const isColdStart = last.status === 503 && last.body.includes("backend_starting");
    if (!isColdStart) return { ...last, attempts: attempt };
    if (attempt < retries) await new Promise((r) => setTimeout(r, retryDelayMs));
  }
  return { ...last, attempts: retries };
}

const FAKE_LOGIN = {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: "probe@invalid.test", password: "wrongpass" }),
};

const checksPerHost = [
  { name: "GET / (версия)", path: "/", want: (r) => r.status === 200, note: (r) => `X-Medbiohim-Build: ${r.headers.get("x-medbiohim-build") ?? "—"}` },
  { name: "GET /api/v1/health", path: "/api/v1/health", want: (r) => r.status === 200, note: (r) => (r.body.match(/"revision":"([^"]+)"/)?.[1] ?? r.body.slice(0, 80)) },
  { name: "GET /api/v1/subjects (гость)", path: "/api/v1/subjects", want: (r) => r.status === 401, note: (r) => `${r.status}` },
  { name: "GET /api/v1/auth/me (гость)", path: "/api/v1/auth/me", want: (r) => r.status === 401, note: (r) => `${r.status}` },
  { name: "POST /auth/login (фейк)", path: "/api/v1/auth/login", init: FAKE_LOGIN, want: (r) => r.status === 401, note: (r) => (r.body.match(/"code":"([^"]+)"/)?.[1] ?? `${r.status}`) },
];

const rows = [];
let failed = 0;

for (const host of HOSTS) {
  for (const check of checksPerHost) {
    const r = await fetchWithRetry(`${host.base}${check.path}`, check.init ?? {});
    const ok = check.want(r);
    if (!ok) failed++;
    rows.push({ target: host.name, check: check.name, ok, attempts: r.attempts, ms: r.ms, detail: check.note(r), status: r.status, error: r.error ?? null });
  }
}

for (const worker of WORKERS) {
  const r = await fetchWithRetry(worker.url);
  const ok = r.status === 200 && r.body.includes('"ok":true');
  if (!ok) failed++;
  const configured = r.body.match(/"configured":(true|false)/)?.[1] ?? null;
  rows.push({ target: `Worker ${worker.name}`, check: "GET /health", ok, attempts: r.attempts, ms: r.ms, detail: configured ? `ok, configured=${configured}` : r.body.slice(0, 80), status: r.status, error: r.error ?? null });
}

if (asJson) {
  console.log(JSON.stringify({ failed, rows }, null, 2));
} else {
  const wTarget = Math.max(...rows.map((r) => r.target.length), 6);
  const wCheck = Math.max(...rows.map((r) => r.check.length), 7);
  console.log(`verify-hosts: ${new Date().toISOString()}`);
  console.log(`${"хост".padEnd(wTarget)}  ${"проверка".padEnd(wCheck)}  статус  попытки      мс  итог  деталь`);
  for (const r of rows) {
    console.log(
      `${r.target.padEnd(wTarget)}  ${r.check.padEnd(wCheck)}  ${String(r.status).padStart(6)}  ${String(r.attempts).padStart(7)}  ${String(r.ms).padStart(7)}  ${(r.ok ? "OK" : "FAIL").padStart(4)}  ${r.detail}${r.error ? ` (${r.error})` : ""}`,
    );
  }
  console.log(failed ? `\nпровалено: ${failed}` : "\nвсе проверки прошли");
}

process.exit(failed ? 1 : 0);
