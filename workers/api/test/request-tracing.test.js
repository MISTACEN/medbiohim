/**
 * REL-001: request tracing — единый request id, структурный лог запроса,
 * negative-проверки на подмену/мусор в x-request-id и отсутствие утечек
 * query/body в лог.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

// Исходники Worker используют относительные импорты без расширения.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* fall through */
      }
    }
    return nextResolve(specifier, context);
  },
});
test.after(() => hooks.deregister());

const { normalizeRequestId, fail, ok } = await import("../src/lib/response.ts");
const { requestTracing } = await import("../src/lib/request-tracing.ts");

async function captureLogs(fn) {
  const logs = [];
  const original = console.log;
  console.log = (...args) => {
    const first = String(args[0] ?? "");
    try {
      const parsed = JSON.parse(first);
      if (parsed?.event === "http_request") logs.push(parsed);
    } catch {
      // прочие логи не относятся к тесту
    }
  };
  try {
    const result = await fn();
    return { result, lines: logs };
  } finally {
    console.log = original;
  }
}

function buildApp() {
  const app = new Hono();
  app.use("*", requestTracing());
  app.get("/api/v1/demo/:id", (c) => c.json(ok({ id: c.req.param("id") }, c.req.header("x-request-id"))));
  app.get("/api/v1/bad", (c) => {
    const { body, status } = fail("VALIDATION_ERROR", "Плохой запрос", 422, c.req.header("x-request-id"));
    return c.json(body, status);
  });
  app.get("/api/v1/boom", () => { throw new Error("boom secret body"); });
  app.onError((_err, c) => {
    const { body, status } = fail("INTERNAL", "Внутренняя ошибка", 500, c.req.header("x-request-id"));
    return c.json(body, status);
  });
  return app;
}

test("REL-001: normalizeRequestId принимает только безопасный id (1..64 [A-Za-z0-9._-])", () => {
  assert.equal(normalizeRequestId("trace-123.A_b"), "trace-123.A_b");
  assert.equal(normalizeRequestId("x".repeat(64)), "x".repeat(64));
  assert.match(normalizeRequestId("x".repeat(65)), /^[0-9a-f]{16}$/);
  assert.match(normalizeRequestId("bad id with space"), /^[0-9a-f]{16}$/);
  assert.match(normalizeRequestId("bad\ninject"), /^[0-9a-f]{16}$/);
  assert.match(normalizeRequestId(""), /^[0-9a-f]{16}$/);
  assert.match(normalizeRequestId(null), /^[0-9a-f]{16}$/);
});

test("REL-001: middleware сохраняет входящий x-request-id, логирует route/status/duration/error_code без query и body", async () => {
  const app = buildApp();
  const { result, lines } = await captureLogs(() => app.request(
    "http://worker.test/api/v1/demo/42?token=super-secret&q=123",
    { headers: { "x-request-id": "trace-ok-1" } },
  ));
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("x-request-id"), "trace-ok-1");
  assert.equal(lines.length, 1);
  const log = lines[0];
  assert.equal(log.request_id, "trace-ok-1");
  assert.equal(log.method, "GET");
  assert.equal(log.status, 200);
  assert.ok(log.route.includes("/api/v1/demo"), `route=${log.route}`);
  assert.equal(typeof log.duration_ms, "number");
  assert.ok(log.duration_ms >= 0);
  assert.equal(log.error_code, null);
  const raw = JSON.stringify(log);
  assert.ok(!raw.includes("super-secret"));
  assert.ok(!raw.includes("?token="));
});

test("REL-001: невалидный x-request-id отбрасывается, в лог и ответ идёт сгенерированный id", async () => {
  const app = buildApp();
  const { result, lines } = await captureLogs(() => app.request(
    "http://worker.test/api/v1/demo/1",
    { headers: { "x-request-id": "bad id with space" } },
  ));
  assert.equal(result.status, 200);
  const rid = result.headers.get("x-request-id");
  assert.match(rid || "", /^[0-9a-f]{16}$/);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].request_id, rid);
  assert.ok(!JSON.stringify(lines[0]).includes("bad id"));
});

test("REL-001: error_code из JSON-ошибки попадает в лог, статус и request_id совпадают", async () => {
  const app = buildApp();
  const { result, lines } = await captureLogs(() => app.request(
    "http://worker.test/api/v1/bad?secret=1",
    { headers: { "x-request-id": "trace-err-1" } },
  ));
  assert.equal(result.status, 422);
  assert.equal(result.headers.get("x-request-id"), "trace-err-1");
  assert.equal(lines.length, 1);
  assert.equal(lines[0].status, 422);
  assert.equal(lines[0].error_code, "VALIDATION_ERROR");
  assert.equal(lines[0].request_id, "trace-err-1");
});

test("REL-001: исключение логируется как status 500 / error_code INTERNAL с тем же request_id (текст ошибки не в логе)", async () => {
  const app = buildApp();
  const { result, lines } = await captureLogs(() => app.request(
    "http://worker.test/api/v1/boom",
    { headers: { "x-request-id": "trace-boom-1" } },
  ));
  assert.equal(result.status, 500);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].request_id, "trace-boom-1");
  assert.equal(lines[0].status, 500);
  assert.equal(lines[0].error_code, "INTERNAL");
  assert.ok(!JSON.stringify(lines[0]).includes("boom secret body"));
});
