/**
 * QA-06: мёртвый маршрут /api/v1/profile.
 *
 * Живой прод отдавал на GET /api/v1/profile 501 ROUTE_NOT_MIGRATED: путь не
 * размечен ни в каноническом воркере, ни в legacy-shadow, поэтому он падал в
 * catch-all 501 и уходил в shadow-fallback. Клиент его не зовёт (профиль —
 * PATCH /settings/profile). Теперь у пути честный 404 NOT_FOUND, а catch-all
 * 501 и живой PATCH /settings/profile остаются на месте.
 *
 * Запросы идут в настоящий составной app (../src/index.ts), не в пересказ.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

// Те же хуки, что в telegram-verification.test.js: index.ts использует
// импорты без расширений и JSON-импорт, которые голый Node не резолвит.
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
      const source = readFileSync(fileURLToPath(url), "utf8");
      return { format: "module", source: `export default ${source};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

const app = (await import("../src/index.ts")).default;

const ORIGIN = "https://api.example.test";

function env(overrides = {}) {
  return {
    SUPABASE_URL: "https://project.supabase.test",
    SUPABASE_ANON_KEY: "fake-anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "fake-service-role-key",
    ...overrides,
  };
}

test("QA-06: GET /api/v1/profile отвечает 404 NOT_FOUND, а не 501-заглушкой", async () => {
  const res = await app.request(`${ORIGIN}/api/v1/profile`, { method: "GET" }, env());
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "NOT_FOUND");
  assert.match(body.requestId, /^[0-9a-z]{16}$/i, "ответ об ошибке несёт requestId");
});

test("QA-06: прочие методы на /api/v1/profile получают тот же 404", async () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    const res = await app.request(`${ORIGIN}/api/v1/profile`, { method }, env());
    assert.equal(res.status, 404, `${method} /api/v1/profile`);
    assert.equal((await res.json()).error.code, "NOT_FOUND", `${method} /api/v1/profile`);
  }
});

test("QA-06: 404 не уходит в shadow-fallback, даже когда MEDBIOHIM_UPSTREAM привязан", async () => {
  let upstreamCalls = 0;
  const upstream = {
    fetch: async () => {
      upstreamCalls += 1;
      return new Response(JSON.stringify({ ok: false, error: { code: "ROUTE_NOT_MIGRATED" } }), {
        status: 501,
        headers: { "content-type": "application/json" },
      });
    },
  };
  const res = await app.request(`${ORIGIN}/api/v1/profile`, { method: "GET" }, env({ MEDBIOHIM_UPSTREAM: upstream }));
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error.code, "NOT_FOUND");
  assert.equal(upstreamCalls, 0, "мёртвый путь не должен тревожить legacy-upstream");
});

test("QA-06: catch-all 501 для незнакомых путей не тронут (на нём держится shadow-fallback)", async () => {
  const res = await app.request(`${ORIGIN}/api/v1/qa06-no-such-route`, { method: "GET" }, env());
  assert.equal(res.status, 501);
  assert.equal((await res.json()).error.code, "ROUTE_NOT_IMPLEMENTED");
});

test("QA-06: живой маршрут PATCH /api/v1/settings/profile не перехвачен ловушкой", async () => {
  const res = await app.request(
    `${ORIGIN}/api/v1/settings/profile`,
    { method: "PATCH", headers: { "content-type": "application/json" }, body: "{}" },
    env(),
  );
  // Без Bearer-токена обработчик настроек отвечает 401 — значит, запрос
  // дошёл до requireAuth живого маршрута, а не до ловушки /profile.
  assert.equal(res.status, 401);
  assert.equal((await res.json()).error.code, "UNAUTHORIZED");
});
