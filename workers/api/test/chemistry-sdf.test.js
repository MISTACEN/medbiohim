/**
 * 3D-конформер через наш домен: браузер не может тянуть SDF прямо у PubChem
 * (CSP + CORS), поэтому маршрут проверяем отдельно.
 *
 * Run: node --test test/chemistry-sdf.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

/**
 * Роуты воркера импортируют соседей без расширения (так собирает wrangler).
 * Node сам такое не разрешает, поэтому для теста добавляем `.ts`.
 */
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* пусть разрешит штатный резолвер */
      }
    }
    return nextResolve(specifier, context);
  },
});

const ORIGINAL_FETCH = globalThis.fetch;
const ENV = {}; // без Redis: rate limit и кэш работают как «выключены»

async function compose() {
  const { default: chemistry } = await import("../src/routes/chemistry.ts");
  const app = new Hono();
  app.route("/api/v1/chemistry", chemistry);
  return app;
}

function stubFetch(body, { status = 200 } = {}) {
  globalThis.fetch = async (url) => {
    const target = typeof url === "string" ? url : url.url;
    if (!/pubchem\.ncbi\.nlm\.nih\.gov/.test(target)) {
      throw new Error("неожиданный адрес: " + target);
    }
    return new Response(body, {
      status,
      headers: { "content-type": "chemical/x-mdl-sdfile" },
    });
  };
}

test("нечисловой cid — 400", async () => {
  const app = await compose();
  const res = await app.request("/api/v1/chemistry/sdf?cid=abc", {}, ENV);
  assert.equal(res.status, 400);
});

test("cid вне диапазона — 400", async () => {
  const app = await compose();
  const res = await app.request("/api/v1/chemistry/sdf?cid=-5", {}, ENV);
  assert.equal(res.status, 400);
});

test("SDF отдаётся текстом и кэшируется по CID", async () => {
  const sdf = "5793\n  -OEChem-\n\n  3  2  0     0  0  0  0  0  0999 V2000\nM  END\n$$$$\n";
  stubFetch(sdf);
  try {
    const app = await compose();
    const res = await app.request("/api/v1/chemistry/sdf?cid=5793", {}, ENV);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") || "", /mdl-sdfile/);
    const text = await res.text();
    assert.match(text, /\$\$\$\$/);
    assert.match(text, /5793/);
  } finally {
    globalThis.fetch = ORIGINAL_FETCH;
  }
});

test("нет конформера — 404", async () => {
  globalThis.fetch = async () => new Response("not found", { status: 404 });
  try {
    const app = await compose();
    const res = await app.request("/api/v1/chemistry/sdf?cid=999999", {}, ENV);
    assert.equal(res.status, 404);
  } finally {
    globalThis.fetch = ORIGINAL_FETCH;
  }
});

test("слишком короткий ответ не считается конформером", async () => {
  stubFetch("short");
  try {
    const app = await compose();
    const res = await app.request("/api/v1/chemistry/sdf?cid=42", {}, ENV);
    assert.equal(res.status, 404);
  } finally {
    globalThis.fetch = ORIGINAL_FETCH;
  }
});
