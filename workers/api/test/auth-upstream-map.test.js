/**
 * wave54 QA-finding-1/2: когда Supabase Auth недоступен (522/503/сеть), /auth/login
 * отвечал 401 INVALID_CREDENTIALS, /register — 400, /refresh — 401 INVALID_REFRESH.
 * Теперь такие ошибки (AuthRetryableFetchError, status 0/5xx) → 503 AUTH_UPSTREAM.
 *
 * Run: node --test test/auth-upstream-map.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isAuthUpstreamFailure } from "../src/routes/auth/shared.ts";
import { AUTH_FETCH_TIMEOUT_MS, authFetch, isAuthUpstreamFailure as libIsAuthUpstreamFailure } from "../src/lib/supabase.ts";

const source = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("isAuthUpstreamFailure: 5xx/сеть — апстрим, 4xx — нет", () => {
  // Реальный ответ supabase-js при 522 от GoTrue (замер 26.12: HTTP 522 за ~20 с).
  assert.equal(isAuthUpstreamFailure({ name: "AuthRetryableFetchError", status: 522, message: "HTTP 522" }), true);
  assert.equal(isAuthUpstreamFailure({ name: "AuthApiError", status: 503 }), true);
  assert.equal(isAuthUpstreamFailure({ status: 0 }), true);
  assert.equal(isAuthUpstreamFailure({ name: "AuthRetryableFetchError" }), true);
  // REVIEW54: transient-ответы GoTrue (rate limit / таймаут) — тоже апстрим.
  assert.equal(isAuthUpstreamFailure({ name: "AuthApiError", status: 429, code: "over_request_rate_limit" }), true);
  assert.equal(isAuthUpstreamFailure({ name: "AuthApiError", status: 408 }), true);
  assert.equal(isAuthUpstreamFailure({ name: "AuthApiError", status: 425 }), true);
  assert.equal(isAuthUpstreamFailure({ name: "AuthApiError", status: 403 }), true);
  // Обычные отказы учётных данных — не апстрим.
  assert.equal(isAuthUpstreamFailure({ name: "AuthApiError", status: 400, code: "invalid_credentials" }), false);
  assert.equal(isAuthUpstreamFailure({ name: "AuthApiError", status: 401 }), false);
  assert.equal(isAuthUpstreamFailure({ code: "email_not_confirmed" }), false);
  assert.equal(isAuthUpstreamFailure(null), false);
  assert.equal(isAuthUpstreamFailure(undefined), false);
});

test("authFetch обрывает зависший fetch по таймауту (быстрый 503 вместо 20 с ожидания)", async () => {
  const timeout = AUTH_FETCH_TIMEOUT_MS;
  assert.ok(timeout >= 5_000 && timeout <= 10_000, `таймаут 5–10 с, сейчас ${timeout}`);
  const original = globalThis.fetch;
  globalThis.fetch = (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal.reason), { once: true });
  });
  const started = Date.now();
  // AbortSignal.timeout() внутри fetchWithTimeout держит unref-таймер: в CI
  // (мало параллельных файлов) event loop мог опустеть раньше срабатывания и
  // node:test помечал тест «Promise resolution is still pending». Держим loop
  // живым ref-таймером, пока не придёт abort.
  const keepAlive = setTimeout(() => {}, 1_000);
  try {
    await assert.rejects(() => authFetch("https://example.invalid/auth/v1/token", {}, 40));
  } finally {
    clearTimeout(keepAlive);
    globalThis.fetch = original;
  }
  assert.ok(Date.now() - started < 1_000, "зависший запрос должен оборваться по таймауту, а не ждать 20 с");
});

test("клиенты Auth используют authFetch с таймаутом", async () => {
  const supabase = await source("../src/lib/supabase.ts");
  const shared = await source("../src/routes/auth/shared.ts");
  assert.match(supabase, /global: \{ fetch: authFetch \}/, "createAnonClient (refresh/recover/verifyBearerUser) — с таймаутом");
  assert.match(shared, /global: \{[\s\S]*?fetch: authFetch/, "clientWithRealIdentity (login/register) — с таймаутом");
});

test("01-session: во всех трёх ветках (login/register/refresh) апстрим отдаёт 503 AUTH_UPSTREAM", async () => {
  const txt = await source("../src/routes/auth/01-session.ts");
  const calls = txt.match(/isAuthUpstreamFailure\(error\)/g) || [];
  assert.equal(calls.length, 3, `ожидалось 3 проверки (login, register, refresh), найдено ${calls.length}`);
  const upstreamBlocks = txt.match(/fail\("AUTH_UPSTREAM", "Сервис авторизации временно недоступен", 503, rid\)/g) || [];
  assert.equal(upstreamBlocks.length, 6, "3 прежних catch-ветки + 3 новых (login, register, refresh)");
  // Проверка апстрима должна идти до маппинга «неверный пароль».
  const loginBlock = txt.slice(txt.indexOf('auth.post("/login"'), txt.indexOf('auth.post("/register"'));
  assert.ok(
    loginBlock.indexOf("isAuthUpstreamFailure(error)") < loginBlock.indexOf("INVALID_CREDENTIALS"),
    "в /login проверка апстрима должна стоять до INVALID_CREDENTIALS",
  );
  const refreshBlock = txt.slice(txt.indexOf('auth.post("/refresh"'), txt.indexOf('auth.post("/logout"'));
  assert.ok(
    refreshBlock.indexOf("isAuthUpstreamFailure(error)") < refreshBlock.indexOf("INVALID_REFRESH"),
    "в /refresh проверка апстрима должна стоять до INVALID_REFRESH",
  );
});

test("REVIEW54: копии isAuthUpstreamFailure (lib/supabase и routes/auth/shared) совпадают", () => {
  const samples = [
    null, undefined, {}, { status: 0 }, { status: 400 }, { status: 401 }, { status: 403 },
    { status: 408 }, { status: 425 }, { status: 429 }, { status: 500 }, { status: 522 }, { status: 503 },
    { name: "AuthRetryableFetchError" }, { name: "AuthApiError", status: 400, code: "invalid_credentials" },
    { code: "email_not_confirmed" },
  ];
  for (const sample of samples) {
    assert.equal(
      libIsAuthUpstreamFailure(sample),
      isAuthUpstreamFailure(sample),
      `копии разошлись на ${JSON.stringify(sample)}`,
    );
  }
});
