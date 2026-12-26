/**
 * M2a: поведенческие тесты /knowledge (индекс знаний в БД).
 *
 * Поднимается настоящий роутер `src/routes/knowledge.ts` вместе с настоящим
 * `middleware/auth.ts` (requireAuth). Подменён только край `lib/supabase.ts`:
 * проверка bearer-токена и клиент БД — фейковые.
 *
 * Проверяем поведение, а не текст исходника:
 *  - без токена (и с чужим токеном) — 401;
 *  - GET /manifest — 200, ok:true, тело = payload манифеста, ETag = "sha256";
 *  - GET /:subject/:section — 200, тело = payload шарда, ETag = "sha256";
 *  - If-None-Match совпал с ETag — 304 без тела; другой — снова 200;
 *  - пустой индекс — 404 NOT_FOUND; ошибка БД — 503 DB_UNAVAILABLE;
 *  - некорректные subject/section — 422 VALIDATION_ERROR (до запроса в БД).
 *
 * Run: node --test test/knowledge-route.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";

import { Hono } from "hono";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

const STUDENT = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.test" };
const STUDENT_TOKEN = "student-token";

const MANIFEST_SHA = "a".repeat(64);
const SHARD_SHA = "b".repeat(64);
const MANIFEST = {
  version: 1,
  subjects: [{ slug: "histology", sections: ["epithelium"] }],
};
const SHARD_PAYLOAD = {
  subject: "histology",
  section: "epithelium",
  blocks: [{ id: "b1", kind: "text", text: "Эпителий" }],
};

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_KNOWLEDGE__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const user = state.tokens[token];
  if (!user) return null;
  return { user, accessToken: token };
}
export function createUserClient(_env, accessToken) {
  return globalThis.__MBH_KNOWLEDGE__.dbFor(accessToken);
}
export function createServiceClient() { return null; }
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() { return null; }
export function isConfigured() { return true; }
`;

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
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/** Мини-клиент Supabase: select/eq/order/limit/maybeSingle/single + thenable. */
function makeDb(tables, state) {
  function from(table) {
    const query = { table, filters: [], limit: null, order: null };
    const rows = () => (tables[table] ||= []);

    function execute() {
      state.queries.push({ table, filters: query.filters.map(([c, v]) => `${c}=${v}`), limit: query.limit });
      if (state.error) return { data: null, error: { message: state.error } };
      let out = rows().slice();
      for (const [column, value] of query.filters) {
        out = out.filter((row) => String(row?.[column]) === String(value));
      }
      if (query.order) {
        const { column, ascending } = query.order;
        out.sort((a, b) => {
          const left = String(a?.[column] ?? "");
          const right = String(b?.[column] ?? "");
          return left < right ? (ascending ? -1 : 1) : left > right ? (ascending ? 1 : -1) : 0;
        });
      }
      if (typeof query.limit === "number") out = out.slice(0, query.limit);
      return { data: out, error: null };
    }

    const api = {
      select() {
        return api;
      },
      eq(column, value) {
        query.filters.push([column, value]);
        return api;
      },
      order(column, options) {
        query.order = { column, ascending: options?.ascending !== false };
        return api;
      },
      limit(value) {
        query.limit = value;
        return api;
      },
      maybeSingle() {
        const result = execute();
        return Promise.resolve({ data: (result.data || [])[0] ?? null, error: result.error });
      },
      single() {
        const result = execute();
        return Promise.resolve({ data: (result.data || [])[0] ?? null, error: result.error });
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve(execute()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }

  return { from };
}

/** Свежее состояние на каждый тест. */
function setup({ shards, error = null } = {}) {
  const tables = {
    knowledge_shards: (shards ?? [
      { subject: "_manifest", section: "_manifest", shard: "manifest.json", payload: MANIFEST, sha256: MANIFEST_SHA },
      { subject: "histology", section: "epithelium", shard: "000.json", payload: SHARD_PAYLOAD, sha256: SHARD_SHA },
      { subject: "histology", section: "epithelium", shard: "001.json", payload: { other: true }, sha256: "c".repeat(64) },
    ]).map((row) => ({ ...row })),
  };
  const state = {
    tokens: { [STUDENT_TOKEN]: STUDENT },
    tables,
    error,
    queries: [],
    dbFor() {
      return makeDb(tables, state);
    },
  };
  globalThis.__MBH_KNOWLEDGE__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: knowledge } = await import("../src/routes/knowledge.ts");
    const app = new Hono();
    app.route("/knowledge", knowledge);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path, { method = "GET", token, headers: extra = {} } = {}) {
  const app = await compose();
  const headers = { ...extra };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await app.request(path, { method, headers }, {});
  const text = await response.text();
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { status: response.status, headers: response.headers, text, body };
}

test("без токена и с чужим токеном: 401 на /manifest и /:subject/:section", async () => {
  setup();

  const manifest = await request("/knowledge/manifest");
  assert.equal(manifest.status, 401);
  assert.equal(manifest.body.ok, false);
  assert.equal(manifest.body.error.code, "UNAUTHORIZED");

  const shard = await request("/knowledge/histology/epithelium", { token: "alien-token" });
  assert.equal(shard.status, 401);
  assert.equal(shard.body.error.code, "UNAUTHORIZED");
});

test("манифест: 200, ok:true, тело = payload манифеста, ETag = \"sha256\", приватный кэш", async () => {
  const state = setup();

  const res = await request("/knowledge/manifest", { token: STUDENT_TOKEN });
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.deepEqual(res.body.data, MANIFEST);
  assert.equal(res.headers.get("etag"), `"${MANIFEST_SHA}"`);
  assert.equal(res.headers.get("cache-control"), "private, max-age=300");

  // Запрос шёл именно за строкой манифеста в knowledge_shards.
  assert.equal(state.queries.length, 1);
  assert.equal(state.queries[0].table, "knowledge_shards");
  assert.deepEqual(state.queries[0].filters, [
    "subject=_manifest",
    "section=_manifest",
    "shard=manifest.json",
  ]);
});

test("шард раздела: 200, payload первого шарда по порядку, ETag по его sha256", async () => {
  const state = setup();

  const res = await request("/knowledge/histology/epithelium", { token: STUDENT_TOKEN });
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.deepEqual(res.body.data, SHARD_PAYLOAD);
  assert.equal(res.headers.get("etag"), `"${SHARD_SHA}"`);
  assert.equal(res.headers.get("cache-control"), "private, max-age=300");

  // Берётся ровно один шард (limit 1) по нужным subject/section.
  assert.equal(state.queries.length, 1);
  assert.deepEqual(state.queries[0].filters, ["subject=histology", "section=epithelium"]);
  assert.equal(state.queries[0].limit, 1);
});

test("If-None-Match совпал с ETag: 304 без тела; чужой ETag — снова 200", async () => {
  setup();

  const manifest = await request("/knowledge/manifest", {
    token: STUDENT_TOKEN,
    headers: { "If-None-Match": `"${MANIFEST_SHA}"` },
  });
  assert.equal(manifest.status, 304);
  assert.equal(manifest.text, "");
  assert.equal(manifest.headers.get("etag"), `"${MANIFEST_SHA}"`);
  assert.equal(manifest.headers.get("cache-control"), "private, max-age=300");

  const shard = await request("/knowledge/histology/epithelium", {
    token: STUDENT_TOKEN,
    headers: { "if-none-match": `"${SHARD_SHA}"` },
  });
  assert.equal(shard.status, 304);
  assert.equal(shard.text, "");

  const stale = await request("/knowledge/histology/epithelium", {
    token: STUDENT_TOKEN,
    headers: { "If-None-Match": `"${"0".repeat(64)}"` },
  });
  assert.equal(stale.status, 200);
  assert.deepEqual(stale.body.data, SHARD_PAYLOAD);
});

test("пустой индекс: 404 NOT_FOUND на манифест и на раздел", async () => {
  setup({ shards: [] });

  const manifest = await request("/knowledge/manifest", { token: STUDENT_TOKEN });
  assert.equal(manifest.status, 404);
  assert.equal(manifest.body.ok, false);
  assert.equal(manifest.body.error.code, "NOT_FOUND");

  const shard = await request("/knowledge/histology/epithelium", { token: STUDENT_TOKEN });
  assert.equal(shard.status, 404);
  assert.equal(shard.body.ok, false);
  assert.equal(shard.body.error.code, "NOT_FOUND");

  // Раздел, которого нет в непустом индексе, — тоже 404.
  setup();
  const missing = await request("/knowledge/biology/cells", { token: STUDENT_TOKEN });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, "NOT_FOUND");
});

test("ошибка БД: 503 DB_UNAVAILABLE на манифест и на раздел", async () => {
  setup({ error: "connection refused" });

  const manifest = await request("/knowledge/manifest", { token: STUDENT_TOKEN });
  assert.equal(manifest.status, 503);
  assert.equal(manifest.body.ok, false);
  assert.equal(manifest.body.error.code, "DB_UNAVAILABLE");

  const shard = await request("/knowledge/histology/epithelium", { token: STUDENT_TOKEN });
  assert.equal(shard.status, 503);
  assert.equal(shard.body.ok, false);
  assert.equal(shard.body.error.code, "DB_UNAVAILABLE");
});

test("некорректный subject/section: 422 VALIDATION_ERROR без запроса в БД", async () => {
  const state = setup();

  const badSubject = await request("/knowledge/_bad/epithelium", { token: STUDENT_TOKEN });
  assert.equal(badSubject.status, 422);
  assert.equal(badSubject.body.error.code, "VALIDATION_ERROR");

  const badSection = await request("/knowledge/histology/epithelium!", { token: STUDENT_TOKEN });
  assert.equal(badSection.status, 422);
  assert.equal(badSection.body.error.code, "VALIDATION_ERROR");

  assert.equal(state.queries.length, 0, "валидация происходит до обращения к БД");
});

test("кириллический slug предмета: алиас ведёт на matematicheskiy_analiz, не 422", async () => {
  const state = setup({
    shards: [
      { subject: "matematicheskiy_analiz", section: "portal", shard: "000.json", payload: SHARD_PAYLOAD, sha256: SHARD_SHA },
    ],
  });

  const cyrillic = await request(`/knowledge/${encodeURIComponent("математический_анализ")}/portal`, {
    token: STUDENT_TOKEN,
  });
  assert.equal(cyrillic.status, 200);
  assert.equal(cyrillic.body.ok, true);
  assert.equal(cyrillic.headers.get("etag"), `"${SHARD_SHA}"`);
  assert.deepEqual(state.queries[0].filters, ["subject=matematicheskiy_analiz", "section=portal"]);

  const latin = await request("/knowledge/matematicheskiy_analiz/portal", { token: STUDENT_TOKEN });
  assert.equal(latin.status, 200);
  assert.deepEqual(state.queries[1].filters, ["subject=matematicheskiy_analiz", "section=portal"]);

  // Алиас не найден в БД — 404, но не 422: валидация пройдена.
  const missing = await request(`/knowledge/${encodeURIComponent("математический_анализ")}/absent`, {
    token: STUDENT_TOKEN,
  });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, "NOT_FOUND");

  // Неизвестный кириллический slug — по-прежнему 422 без запроса в БД.
  const before = state.queries.length;
  const unknown = await request(`/knowledge/${encodeURIComponent("неизвестный_предмет")}/portal`, {
    token: STUDENT_TOKEN,
  });
  assert.equal(unknown.status, 422);
  assert.equal(unknown.body.error.code, "VALIDATION_ERROR");
  assert.equal(state.queries.length, before, "валидация происходит до обращения к БД");
});

test("маршрут знаний зарегистрирован в index.ts под /api/v1/knowledge", async () => {
  const index = await source("../src/index.ts");
  assert.match(index, /import knowledge from "\.\/routes\/knowledge"/);
  assert.match(index, /v1\.route\("\/knowledge", knowledge\)/);
});

test("knowledge_shards migration has RLS, read policy and no authenticated writes", async () => {
  const migration = await source("../../../database/migrations/20261219120000_knowledge_shards.sql");
  assert.match(migration, /create table if not exists public\.knowledge_shards/);
  assert.match(migration, /primary key \(subject, section, shard\)/);
  assert.match(migration, /alter table public\.knowledge_shards enable row level security/);
  assert.match(migration, /create policy knowledge_shards_read on public\.knowledge_shards/);
  assert.match(migration, /grant select on public\.knowledge_shards to authenticated/);
  assert.doesNotMatch(migration, /grant (insert|update|delete)/i);
});

test("knowledge importer is dry by default and only upserts on --apply", async () => {
  const importer = await source("../../../tools/knowledge/import_knowledge_db.mjs");
  assert.match(importer, /--apply/);
  assert.match(importer, /--dry/);
  assert.match(importer, /insert into public\.knowledge_shards/);
  assert.match(importer, /on conflict \(subject, section, shard\) do update/);
  assert.doesNotMatch(importer, /delete from/i);
  assert.doesNotMatch(importer, /drop table/i);
});
