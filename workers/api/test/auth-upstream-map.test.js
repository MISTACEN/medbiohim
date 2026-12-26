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

const source = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("isAuthUpstreamFailure: 5xx/сеть — апстрим, 4xx — нет", () => {
  // Реальный ответ supabase-js при 522 от GoTrue (замер 26.12: HTTP 522 за ~20 с).
  assert.equal(isAuthUpstreamFailure({ name: "AuthRetryableFetchError", status: 522, message: "HTTP 522" }), true);
  assert.equal(isAuthUpstreamFailure({ name: "AuthApiError", status: 503 }), true);
  assert.equal(isAuthUpstreamFailure({ status: 0 }), true);
  assert.equal(isAuthUpstreamFailure({ name: "AuthRetryableFetchError" }), true);
  // Обычные отказы учётных данных — не апстрим.
  assert.equal(isAuthUpstreamFailure({ name: "AuthApiError", status: 400, code: "invalid_credentials" }), false);
  assert.equal(isAuthUpstreamFailure({ name: "AuthApiError", status: 401 }), false);
  assert.equal(isAuthUpstreamFailure({ code: "email_not_confirmed" }), false);
  assert.equal(isAuthUpstreamFailure(null), false);
  assert.equal(isAuthUpstreamFailure(undefined), false);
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
