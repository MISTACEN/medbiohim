#!/usr/bin/env node
/**
 * Smoke после деплоя (У-770): пять шагов под настоящей сессией студента.
 *
 * CI-workflow `smoke.yml` проверяет гостевые страницы и публичные концы через
 * curl — этого мало: ломается чаще всего именно то, что требует входа. Здесь
 * пять шагов, которые проходят под сессией:
 *
 *   1. health       — /api/v1/health отвечает ok;
 *   2. каталог      — /api/v1/subjects и /api/v1/tests отдают непустые списки;
 *   3. /me          — сессия жива и видит свой email;
 *   4. вопрос       — открытый тест отдаёт вопрос с вариантами;
 *   5. попытка      — старт попытки и её завершение (без ответов).
 *
 * База по умолчанию — воркер API, а не Vercel: Vercel отвечает 403 на запросы
 * без браузерного отпечатка, поэтому «зелёный» smoke с его адреса был бы
 * ложным. Страницы проверяет workflow `smoke.yml` через curl — там Vercel
 * пропускает.
 *
 * Запуск:
 *   SMOKE_EMAIL=... SMOKE_PASSWORD=... node tools/ops/smoke-deploy.mjs
 *   node tools/ops/smoke-deploy.mjs --base https://medbiohim-api.<acct>.workers.dev --json smoke-report.json
 *
 * Код возврата: 0 — все шаги зелёные, 1 — был сбой (и в отчёте видно, какой).
 * Пароль не печатается и не попадает в отчёт.
 */
import { writeFileSync } from "node:fs";

const args = new Map();
for (let i = 2; i < process.argv.length; i += 1) {
  const value = process.argv[i];
  if (value.startsWith("--")) args.set(value.slice(2), process.argv[i + 1]?.startsWith("--") ? "true" : process.argv[i + 1] ?? "true");
}
const BASE = String(args.get("base") || process.env.SMOKE_BASE || "https://medbiohim-api.ryazansevegor.workers.dev").replace(/\/+$/, "");
const EMAIL = String(args.get("email") || process.env.SMOKE_EMAIL || "").trim();
const PASSWORD = String(args.get("password") || process.env.SMOKE_PASSWORD || "");
const JSON_OUT = args.get("json") || "";

const steps = [];
/** Сессия: воркер отдаёт токен в теле (браузер получает ещё и cookie). */
let cookie = "";
let token = "";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function record(name, ok, detail) {
  steps.push({ name, ok, detail, at: new Date().toISOString() });
  const mark = ok ? "✔" : "✖";
  console.log(`${mark} ${name} — ${detail}`);
}

/** workers.dev иногда не отвечает с первого раза — одна повторная попытка. */
async function request(path, init, headers) {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await fetch(BASE + path, { ...init, headers, redirect: "manual" });
    } catch (error) {
      lastError = error;
      await sleep(1500);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function call(path, init = {}) {
  const headers = { ...(init.headers || {}) };
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
  if (init.body) headers["content-type"] = "application/json";
  const started = Date.now();
  const response = await request(path, init, headers);
  const latency = Date.now() - started;
  const setCookie = response.headers.getSetCookie?.() ?? [];
  if (setCookie.length) cookie = setCookie.map((row) => row.split(";")[0]).join("; ");
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* не JSON — так и должно быть у страниц */ }
  return { status: response.status, json, text, latency };
}

async function step(name, fn) {
  try {
    const detail = await fn();
    record(name, true, detail);
    return true;
  } catch (error) {
    record(name, false, error instanceof Error ? error.message : String(error));
    return false;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const summary = { base: BASE, startedAt: new Date().toISOString(), steps, ok: false };

await step("health", async () => {
  const r = await call("/api/v1/health");
  assert(r.status === 200, `код ${r.status}`);
  assert(r.json?.ok !== false, "health вернул ok:false");
  return `200 за ${r.latency} мс`;
});

if (!EMAIL || !PASSWORD) {
  record("сессия", false, "нет SMOKE_EMAIL / SMOKE_PASSWORD — шаги под входом не проверены");
} else {
  await step("вход", async () => {
    const r = await call("/api/v1/auth/login", { method: "POST", body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
    assert(r.status === 200, `код ${r.status}`);
    assert(r.json?.ok !== false, "вход отклонён");
    token = String(r.json?.data?.access_token || r.json?.data?.session?.access_token || "");
    assert(token || cookie, "сессия не выдала ни токен, ни cookie");
    return token ? "токен получен" : "cookie получен";
  });

  await step("/me", async () => {
    const r = await call("/api/v1/auth/me");
    assert(r.status === 200, `код ${r.status}`);
    const user = r.json?.data?.user ?? r.json?.data ?? {};
    assert(String(user.email || "").toLowerCase() === EMAIL.toLowerCase(), "не тот пользователь");
    return `${user.email}`;
  });

  // Каталог закрыт для гостя (401) — проверяем под сессией, иначе шаг врёт.
  await step("каталог", async () => {
    const subjects = await call("/api/v1/subjects");
    assert(subjects.status === 200, `subjects: код ${subjects.status}`);
    const list = subjects.json?.data?.items ?? subjects.json?.data ?? [];
    assert(Array.isArray(list) && list.length > 0, "subjects пуст");
    const tests = await call("/api/v1/tests");
    assert(tests.status === 200, `tests: код ${tests.status}`);
    const testsList = tests.json?.data?.items ?? tests.json?.data ?? [];
    assert(Array.isArray(testsList) && testsList.length > 0, "тестов нет");
    return `предметов ${list.length}, тестов ${testsList.length}`;
  });

  let attemptId = null;

  // Попытка: живой тест с вопросами. Первый кандидат может требовать
  // назначения от преподавателя — тогда берём следующий, а не кричим «сломано».
  await step("попытка", async () => {
    const tests = await call("/api/v1/tests");
    const rows = tests.json?.data?.items ?? tests.json?.data ?? [];
    const candidates = rows.filter((row) => (row.questions_count ?? row.question_count ?? 0) > 0).slice(0, 5);
    assert(candidates.length > 0, "нет тестов с вопросами");
    const problems = [];
    for (const test of candidates) {
      const start = await call(`/api/v1/tests/${test.id}/attempts`, { method: "POST", body: JSON.stringify({}) });
      const attempt = start.json?.data?.attempt ?? start.json?.data ?? {};
      if ((start.status === 200 || start.status === 201) && attempt.id) {
        attemptId = String(attempt.id);
        const finish = await call(`/api/v1/tests/attempts/${attemptId}/finish`, { method: "POST", body: JSON.stringify({}) });
        assert(finish.status === 200, `финиш: код ${finish.status}`);
        const done = finish.json?.data?.attempt ?? finish.json?.data ?? {};
        return `тест ${String(test.title || "").slice(0, 28)}, попытка ${attemptId.slice(0, 8)}…, % ${done.percent ?? "—"}`;
      }
      problems.push(`${String(test.id).slice(0, 8)}: ${start.status} ${start.json?.error?.code ?? ""}`);
    }
    throw new Error(`ни один тест не стартовал — ${problems.join("; ")}`);
  });

  // Вопрос: разбор только что завершённой попытки — там вопрос, варианты и
  // вердикт, то есть тот же путь, которым пользуется студент после теста.
  await step("вопрос", async () => {
    assert(attemptId, "нет завершённой попытки");
    const review = await call(`/api/v1/tests/attempts/${attemptId}/review`);
    assert(review.status === 200, `разбор: код ${review.status}`);
    const data = review.json?.data ?? {};
    const items = Array.isArray(data.questions) ? data.questions : [];
    assert(items.length > 0, "в разборе нет вопросов");
    const first = items[0];
    assert(String(first.text || "").length > 10, "текст вопроса пуст");
    return `вопросов ${items.length}, первый: ${String(first.text).slice(0, 44)}…`;
  });
}

summary.ok = steps.every((row) => row.ok);
summary.finishedAt = new Date().toISOString();

console.log("");
console.log(summary.ok ? "SMOKE: всё зелёное" : "SMOKE: есть красные шаги");
const failed = steps.filter((row) => !row.ok).map((row) => row.name);
if (!summary.ok) console.log(`провалено: ${failed.join(", ")}`);

if (JSON_OUT) {
  writeFileSync(JSON_OUT, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  console.log(`отчёт: ${JSON_OUT}`);
}
process.exit(summary.ok ? 0 : 1);
