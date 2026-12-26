/**
 * QA54-PROGRESS-SHELL (волна 54): GET /tests/readiness запускает чтения тем,
 * прогресса и подготовки одним раундом (Promise.all), а не тремя
 * последовательными await — иначе холодный /progress дольше 3 с.
 *
 * Run: cd workers/api && node --test test/readiness-parallel.test.js
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.includes("middleware/auth")) {
      return { url: "virtual:auth-middleware", shortCircuit: true };
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* fall through */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "virtual:auth-middleware") {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          export async function requireAuth(c, next) { await next(); }
          export async function requireAdmin(c, next) { await next(); }
          export async function optionalAuth(c, next) { await next(); }
        `,
      };
    }
    return nextLoad(url, context);
  },
});
after(() => hooks.deregister());

const { Hono } = await import("hono");
const { registerReadinessRoutes } = await import("../src/routes/tests/08-readiness.ts");

function fakeSupabase(pending) {
  return {
    from(table) {
      const query = {
        table,
        select() { return query; },
        order() { return query; },
        limit() { return query; },
        eq() { return query; },
        in() { return query; },
        not() { return query; },
        then(resolve, reject) {
          pending.push({ table, resolve, reject });
        },
      };
      return query;
    },
  };
}

test("readiness: три чтения уходят одновременно", async () => {
  const pending = [];
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.set("supabase", fakeSupabase(pending));
    c.set("user", { id: "11111111-1111-4111-8111-111111111111" });
    await next();
  });
  registerReadinessRoutes(app);

  const responsePromise = app.request("/readiness", {}, {});
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.deepEqual(
    pending.map((p) => p.table).sort(),
    ["test_preparation_results", "topics", "user_topic_progress"],
    "все три запроса должны стартовать до ответа первого",
  );

  for (const item of pending) {
    if (item.table === "topics") item.resolve({ data: [{ id: "t1", title: "Тема 1" }], error: null });
    else if (item.table === "user_topic_progress") item.resolve({ data: [{ topic_id: "t1", percent: 80 }], error: null });
    else item.resolve({ data: [], error: null });
  }
  const response = await responsePromise;
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.started, 1, "прогресс по теме засчитан");
});
