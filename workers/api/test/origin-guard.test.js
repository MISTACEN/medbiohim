/**
 * B-031 — сверка Origin у мутирующих запросов /api/v1.
 *
 * Контракт, который фиксируем:
 *  - браузерная мутация с чужим Origin gets 403 до маршрута (не 401 и не 200);
 *  - мутация с доверенного origin доходит до маршрута и получает его обычный
 *    401 без токена — guard ничего не «съедает»;
 *  - запрос без Origin (Telegram-бот, cron, curl, healthcheck, Next-прокси,
 *    сами тесты) проходит: серверный клиент браузерного Origin не имеет;
 *  - чтение и OPTIONS-guard не трогает, CORS-предпросмотр отвечает 204;
 *  - guard смонтирован именно на /api/v1, а не на всём приложении.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

// ---------------------------------------------------------------------------
// Плагины загрузки: исходники Worker'а используют относительные импорты без
// расширения и JSON-импорт, которые bare Node не принимает. Хуки — только
// обвязка загрузчика, они не меняют ни текст, ни поведение кода.
// ---------------------------------------------------------------------------
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* fall through to the real resolver */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith(".json")) {
      const text = readFileSync(fileURLToPath(url), "utf8");
      return { format: "module", source: `export default ${text};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

const ALLOWED = "https://medbiohim.vercel.app";
const EVIL = "https://evil.example";

/** То же окружение, что в остальных контрактных тестах, плюс явный список origin'ов. */
const ENV = {
  SUPABASE_URL: "https://project.supabase.test",
  SUPABASE_ANON_KEY: "fake-anon-key",
  CORS_ORIGINS: `${ALLOWED},http://localhost:3000`,
};

const app = async () => (await import("../src/index.ts")).default;

test("B-031: браузерная мутация с чужим Origin получает 403 до маршрута", async () => {
  const worker = await app();
  for (const method of ["POST", "DELETE", "PUT", "PATCH"]) {
    const res = await worker.request("/api/v1/account/deletion", {
      method,
      headers: { Origin: EVIL, "Content-Type": "application/json" },
      body: method === "DELETE" ? undefined : "{}",
    }, ENV);
    assert.equal(res.status, 403, `${method} с чужим Origin должен быть отклонён`);
    const body = await res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error.code, "CROSS_ORIGIN_BLOCKED");
    assert.equal(body.data, undefined, "отказ не должен содержать данных");
  }
});

test("B-031: доверенный Origin проходит guard и получает обычный 401", async () => {
  const worker = await app();
  for (const [method, path] of [
    ["POST", "/api/v1/account/deletion"],
    ["DELETE", "/api/v1/account/deletion"],
  ]) {
    const res = await worker.request(path, {
      method,
      headers: { Origin: ALLOWED, "Content-Type": "application/json" },
      body: method === "DELETE" ? undefined : "{}",
    }, ENV);
    assert.equal(res.status, 401, `${method} ${path}: guard не должен подменять ответ маршрута`);
    const body = await res.json();
    assert.equal(body.error.code, "UNAUTHORIZED");
  }
});

test("B-031: запрос без Origin (бот, cron, curl, тесты) не блокируется", async () => {
  const worker = await app();
  for (const method of ["POST", "DELETE", "PUT", "PATCH"]) {
    const res = await worker.request("/api/v1/account/deletion", {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "DELETE" ? undefined : "{}",
    }, ENV);
    // guard не должен отвечать 403: дальше решает маршрут (401 или 501 для
    // нереализованного метода), но не Origin.
    assert.notEqual(res.status, 403, `${method} без Origin не должен блокироваться guard'ом`);
    if (method === "POST" || method === "DELETE") {
      assert.equal(res.status, 401, `${method} без Origin должен доходить до авторизации`);
    }
  }
});

test("B-031: Origin сравнивается нормализованно (регистр, хвостовой слеш)", async () => {
  const worker = await app();
  const res = await worker.request("/api/v1/account/deletion", {
    method: "POST",
    headers: { Origin: "https://MEDBIOHIM.Vercel.app/", "Content-Type": "application/json" },
    body: "{}",
  }, ENV);
  assert.equal(res.status, 401);
});

test("B-031: sandboxed Origin null отклоняется", async () => {
  const worker = await app();
  const res = await worker.request("/api/v1/account/deletion", {
    method: "POST",
    headers: { Origin: "null", "Content-Type": "application/json" },
    body: "{}",
  }, ENV);
  assert.equal(res.status, 403);
});

test("B-031: Sec-Fetch-Site: cross-site без Origin отклоняется", async () => {
  const worker = await app();
  const res = await worker.request("/api/v1/account/deletion", {
    method: "POST",
    headers: { "Sec-Fetch-Site": "cross-site", "Content-Type": "application/json" },
    body: "{}",
  }, ENV);
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.equal(body.error.code, "CROSS_ORIGIN_BLOCKED");
});

test("B-031: Sec-Fetch-Site: same-origin без Origin не блокируется", async () => {
  const worker = await app();
  const res = await worker.request("/api/v1/account/deletion", {
    method: "POST",
    headers: { "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json" },
    body: "{}",
  }, ENV);
  assert.equal(res.status, 401);
});

test("B-031: чтение с чужим Origin guard не блокирует — решает авторизация", async () => {
  const worker = await app();
  const res = await worker.request("/api/v1/account/export", {
    method: "GET",
    headers: { Origin: EVIL },
  }, ENV);
  assert.equal(res.status, 401, "GET — безопасный метод, его проверяет requireAuth");
});

test("B-031: OPTIONS-предпросмотр CORS отвечает 204 и не ломается guard'ом", async () => {
  const worker = await app();
  const res = await worker.request("/api/v1/account/deletion", {
    method: "OPTIONS",
    headers: { Origin: EVIL, "Access-Control-Request-Method": "POST" },
  }, ENV);
  assert.equal(res.status, 204);
  assert.match(res.headers.get("access-control-allow-methods") || "", /DELETE/);
});

test("B-031: без CORS_ORIGINS сверяется APP_ORIGIN", async () => {
  const worker = await app();
  const env = { SUPABASE_URL: ENV.SUPABASE_URL, SUPABASE_ANON_KEY: ENV.SUPABASE_ANON_KEY, APP_ORIGIN: ALLOWED };
  const blocked = await worker.request("/api/v1/account/deletion", {
    method: "POST",
    headers: { Origin: EVIL, "Content-Type": "application/json" },
    body: "{}",
  }, env);
  assert.equal(blocked.status, 403);
  const allowed = await worker.request("/api/v1/account/deletion", {
    method: "POST",
    headers: { Origin: ALLOWED, "Content-Type": "application/json" },
    body: "{}",
  }, env);
  assert.equal(allowed.status, 401);
});

test("B-031: guard смонтирован на /api/v1, а не на всём приложении", async () => {
  const index = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
  assert.match(index, /import \{ originGuard \} from "\.\/middleware\/origin"/);
  assert.match(index, /v1\.use\("\*", originGuard\)/);
  assert.doesNotMatch(index, /app\.use\("\*", originGuard\)/);
  // healthcheck и прочие серверные вызовы остаются доступными.
  const worker = await app();
  const health = await worker.request("/health", { method: "GET" }, ENV);
  assert.equal(health.status, 200);
});
