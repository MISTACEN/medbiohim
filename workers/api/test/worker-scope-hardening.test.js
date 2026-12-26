/**
 * pack-25 (M2b): поведенческие проверки user_id-скоупа сервисных запросов.
 *
 * Сервисный клиент читает/пишет строки Supabase по `id` в обход RLS, поэтому
 * владение должно быть частью самого запроса, а не проверкой после чтения.
 * Тест поднимает настоящие обработчики (Hono-роутеры и loadOwnedSession) и
 * подменяет только край: `lib/supabase.ts` (токен + клиент БД) и
 * `lib/redis.ts` (rateLimit). Заглушка БД честно применяет все `.eq(...)`
 * фильтры, поэтому запрос без `user_id` вернул бы чужую строку и тест упал бы.
 *
 * Run: node --test test/worker-scope-hardening.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";

import { Hono } from "hono";
import { documentBridgeCode, signBridgeCode } from "../src/routes/mentor/model.ts";

const OWNER = { id: "11111111-1111-4111-8111-111111111111", email: "owner@example.test" };
const OTHER = { id: "22222222-2222-4222-8222-222222222222", email: "other@example.test" };
const STAFF = { id: "33333333-3333-4333-8333-333333333333", email: "staff@example.test" };

const SESSION_ID = "44444444-4444-4444-8444-444444444444";
const ATTEMPT_ID = "55555555-5555-4555-8555-555555555555";
const FILE_ID = "66666666-6666-4666-8666-666666666666";
const BRIDGE_SECRET = "test-bridge-secret";

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_SCOPE__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const user = state.tokens[token];
  if (!user) return null;
  return { user, accessToken: token };
}
export function createUserClient(_env, _accessToken) {
  return globalThis.__MBH_SCOPE__.db;
}
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() {
  return globalThis.__MBH_SCOPE__.db;
}
export function createServiceClient() {
  return globalThis.__MBH_SCOPE__.db;
}
export function isConfigured() { return true; }
`;

const REDIS_STUB = `
export async function rateLimit(_env, key, limit, windowSeconds) {
  const state = globalThis.__MBH_SCOPE__;
  state.rateCalls.push({ key, limit, windowSeconds });
  return state.rateAllowed === false
    ? { allowed: false, remaining: 0 }
    : { allowed: true, remaining: limit };
}
export function getRedis() { return null; }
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
    if (url.endsWith("/lib/redis.ts")) return { format: "module", source: REDIS_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/** Мини-клиент Supabase: eq/is/in/gte/lt/neq, order/limit, insert/upsert/update/delete. */
function makeDb(state) {
  let autoId = 0;

  function from(table) {
    const query = {
      table,
      filters: [],
      limit: null,
      action: "select",
      pending: null,
      patch: null,
      head: false,
      onConflict: null,
    };
    const rows = () => (state.tables[table] ||= []);

    function match(row) {
      for (const filter of query.filters) {
        const value = row?.[filter.column];
        if (filter.type === "eq" && String(value) !== String(filter.value)) return false;
        if (filter.type === "neq" && String(value) === String(filter.value)) return false;
        if (filter.type === "is") {
          const isNull = value === null || value === undefined;
          if (filter.value === null ? !isNull : value !== filter.value) return false;
        }
        if (filter.type === "in" && !filter.values.map((v) => String(v)).includes(String(value))) return false;
        if (filter.type === "gte" && String(value ?? "") < String(filter.value)) return false;
        if (filter.type === "lt" && String(value ?? "") >= String(filter.value)) return false;
      }
      return true;
    }

    function matched() {
      let out = rows().filter(match);
      if (typeof query.limit === "number") out = out.slice(0, query.limit);
      return out;
    }

    function execute() {
      if (query.action === "insert") {
        const inserted = (Array.isArray(query.pending) ? query.pending : [query.pending]).map((row) => {
          autoId += 1;
          return {
            id: row.id ?? `${table}-${autoId}`,
            created_at: row.created_at ?? new Date().toISOString(),
            ...row,
          };
        });
        rows().push(...inserted);
        return { data: inserted, error: null, count: inserted.length };
      }
      if (query.action === "upsert") {
        const row = Array.isArray(query.pending) ? query.pending[0] : query.pending;
        const keys = String(query.onConflict || "").split(",").filter(Boolean);
        const existing = keys.length
          ? rows().find((item) => keys.every((key) => String(item[key]) === String(row[key])))
          : rows().find((item) => String(item.id) === String(row.id));
        if (existing) Object.assign(existing, row);
        else rows().push({ ...row });
        return { data: [existing || row], error: null, count: 1 };
      }
      if (query.action === "update") {
        const target = matched();
        state.calls.push({ action: "update", table, filters: query.filters.slice(), patch: query.patch });
        for (const row of target) Object.assign(row, query.patch);
        return { data: target, error: null, count: target.length };
      }
      if (query.action === "delete") {
        const target = matched();
        state.calls.push({ action: "delete", table, filters: query.filters.slice() });
        state.tables[table] = rows().filter((row) => !target.includes(row));
        return { data: target, error: null, count: target.length };
      }
      if (query.head) {
        const count = matched().length;
        return { data: null, error: null, count };
      }
      const out = matched();
      return { data: out, error: null, count: out.length };
    }

    const api = {
      select(_columns, options) {
        if (options?.head) query.head = true;
        return api;
      },
      insert(row) {
        query.action = "insert";
        query.pending = row;
        return api;
      },
      upsert(row, options) {
        query.action = "upsert";
        query.pending = row;
        query.onConflict = options?.onConflict ?? null;
        return api;
      },
      update(patch) {
        query.action = "update";
        query.patch = patch;
        return api;
      },
      delete() {
        query.action = "delete";
        return api;
      },
      eq(column, value) {
        query.filters.push({ type: "eq", column, value });
        return api;
      },
      neq(column, value) {
        query.filters.push({ type: "neq", column, value });
        return api;
      },
      is(column, value) {
        query.filters.push({ type: "is", column, value });
        return api;
      },
      in(column, values) {
        query.filters.push({ type: "in", column, values });
        return api;
      },
      gte(column, value) {
        query.filters.push({ type: "gte", column, value });
        return api;
      },
      lt(column, value) {
        query.filters.push({ type: "lt", column, value });
        return api;
      },
      not(column, operator, value) {
        // в проверяемых запросах встречается только `not(col, "is", null)`
        query.filters.push({ type: operator === "is" && value === null ? "is" : "eq", column, value });
        return api;
      },
      order() {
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

  const db = { from, schema: () => db };
  return db;
}

function setup(tables = {}) {
  const state = {
    tokens: {
      "owner-token": OWNER,
      "other-token": OTHER,
      "staff-token": STAFF,
    },
    tables: {
      user_roles: [],
      ...tables,
    },
    calls: [],
    rateCalls: [],
    rateAllowed: true,
  };
  state.db = makeDb(state);
  globalThis.__MBH_SCOPE__ = state;
  return state;
}

async function jsonRequest(app, path, { method = "GET", token, body, env = {} } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await app.request(
    path,
    { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) },
    env,
  );
  return { status: response.status, body: await response.json() };
}

test("mentor/results: чужой файл — stored:false, свой — сохраняется (владение в запросе)", async () => {
  const state = setup({
    files: [
      {
        id: FILE_ID,
        status: "active",
        object_key: `users/${OTHER.id}/doc.pdf`,
        uploaded_by: OTHER.id,
      },
    ],
    bridge_document_results: [],
  });
  const { default: results } = await import("../src/routes/mentor/results.ts");
  const app = new Hono();
  app.route("/mentor", results);

  const env = { BRIDGE_SECRET, MENTOR_ENABLED: "1" };
  const payload = {
    file_id: FILE_ID,
    user_id: OWNER.id,
    version: "v1",
    pages: [{ index: 0 }],
    fragments: [],
    route: [],
  };
  const signed = () =>
    signBridgeCode(BRIDGE_SECRET, documentBridgeCode(FILE_ID, OWNER.id));

  // Файл принадлежит другому пользователю: результат не сохраняется,
  // но ответ 200 со stored:false (404 сломал бы PdfMentor).
  let { timestamp, signature } = await signed();
  const request = async (sig) => {
    const response = await app.request(
      "/mentor/results",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-bridge-timestamp": String(sig.timestamp),
          "x-bridge-signature": sig.signature,
        },
        body: JSON.stringify(payload),
      },
      env,
    );
    return { status: response.status, body: await response.json() };
  };

  const denied = await request({ timestamp, signature });
  assert.equal(denied.status, 200);
  assert.equal(denied.body.ok, true);
  assert.equal(denied.body.data.stored, false);
  assert.equal(denied.body.data.reason, "NOT_FOUND");
  assert.equal(state.tables.bridge_document_results.length, 0, "чужой файл не записан");

  // Свой файл (uploaded_by совпадает с user_id из подписи) сохраняется.
  state.tables.files[0] = {
    id: FILE_ID,
    status: "active",
    object_key: "histology/common.pdf",
    uploaded_by: OWNER.id,
  };
  ({ timestamp, signature } = await signed());
  const stored = await request({ timestamp, signature });
  assert.equal(stored.status, 200);
  assert.equal(stored.body.data.stored, true);
  assert.equal(state.tables.bridge_document_results.length, 1);
  assert.equal(state.tables.bridge_document_results[0].user_id, OWNER.id);
});

test("labs/03-session: не-staff читает lab_sessions с user_id-скоупом, staff — без", async () => {
  const state = setup({
    lab_sessions: [{ id: SESSION_ID, user_id: OWNER.id, progress_pct: 50 }],
    laboratory_checkpoints: [],
    laboratory_results: [],
  });
  const { registerSessionRoutes } = await import("../src/routes/labs/03-session.ts");
  const app = new Hono();
  registerSessionRoutes(app);

  // Чужой студент: строка есть в таблице, но фильтр user_id её не отдаёт.
  // (03-session возвращает в c.json обёртку fail() целиком, поэтому тело
  // ответа — { body: { error: { code } }, status } при HTTP 404.)
  const foreign = await jsonRequest(app, `/${SESSION_ID}`, { token: "other-token" });
  assert.equal(foreign.status, 404);
  assert.equal(foreign.body.body?.error?.code ?? foreign.body.error?.code, "NOT_FOUND");

  // Владелец видит свою сессию.
  const own = await jsonRequest(app, `/${SESSION_ID}`, { token: "owner-token" });
  assert.equal(own.status, 200);
  assert.equal(own.body.data.session.id, SESSION_ID);

  // Преподаватель (staff) читает без user_id-скоупа.
  state.tables.user_roles.push({ user_id: STAFF.id, roles: { code: "teacher" } });
  const staff = await jsonRequest(app, `/${SESSION_ID}`, { token: "staff-token" });
  assert.equal(staff.status, 200);
  assert.equal(staff.body.data.session.user_id, OWNER.id);
});

test("diagnosticum/session /hint: чужая попытка — 404, UPDATE скоупится user_id", async () => {
  const state = setup({
    diagnosticum_attempts: [
      {
        id: ATTEMPT_ID,
        user_id: OWNER.id,
        mode: "identify",
        section: "Соединительные ткани",
        guide_key: "hyaline-cartilage",
        question: { prompt: "Что на снимке?" },
        answers: { parts: {} },
        hints: [],
        hints_used: 0,
        answered_at: null,
        session_id: null,
        created_at: new Date().toISOString(),
      },
    ],
    preparation_guides: [
      { key: "hyaline-cartilage", system: "Опорные ткани", section: "Соединительные ткани" },
    ],
    preparation_structures: [],
  });
  const { default: sessionRoute } = await import("../src/routes/diagnosticum/session.ts");
  const app = new Hono();
  app.route("/diagnosticum", sessionRoute);

  // Чужой студент: попытка не найдена, подсказка не записана.
  const foreign = await jsonRequest(app, "/diagnosticum/hint", {
    method: "POST",
    token: "other-token",
    body: { attempt_id: ATTEMPT_ID, level: 1 },
  });
  assert.equal(foreign.status, 404);
  assert.equal(foreign.body.error.code, "NOT_FOUND");
  assert.deepEqual(state.tables.diagnosticum_attempts[0].hints, []);
  assert.equal(state.calls.filter((call) => call.action === "update").length, 0);

  // Владелец получает подсказку; UPDATE несёт и id попытки, и user_id.
  const own = await jsonRequest(app, "/diagnosticum/hint", {
    method: "POST",
    token: "owner-token",
    body: { attempt_id: ATTEMPT_ID, level: 1 },
  });
  assert.equal(own.status, 200);
  assert.equal(own.body.ok, true);
  assert.equal(own.body.data.level, 1);
  assert.match(own.body.data.hint, /Опорные ткани/);
  assert.deepEqual(state.tables.diagnosticum_attempts[0].hints, [1]);

  const update = state.calls.find((call) => call.action === "update" && call.table === "diagnosticum_attempts");
  assert.ok(update, "UPDATE попытки должен выполниться");
  assert.ok(
    update.filters.some((filter) => filter.column === "id" && filter.value === ATTEMPT_ID),
    "UPDATE по id попытки",
  );
  assert.ok(
    update.filters.some((filter) => filter.column === "user_id" && filter.value === OWNER.id),
    "UPDATE скоупится user_id",
  );
});

test("diagnosticum/sessions-model: loadOwnedSession фильтрует сессию по user_id", async () => {
  const state = setup({
    diagnosticum_sessions: [
      {
        id: SESSION_ID,
        user_id: OWNER.id,
        mode: "identify",
        section: "",
        timer_sec: null,
        status: "in_progress",
        score: null,
        correct_count: 0,
        total_count: 0,
        created_at: new Date().toISOString(),
        finished_at: null,
      },
    ],
    diagnosticum_attempts: [],
  });
  const { loadOwnedSession } = await import("../src/routes/diagnosticum/sessions-model.ts");

  // Чужая сессия неотличима от несуществующей.
  const foreign = await loadOwnedSession(state.db, SESSION_ID, OTHER.id);
  assert.deepEqual(foreign, { error: "NOT_FOUND" });

  const own = await loadOwnedSession(state.db, SESSION_ID, OWNER.id);
  assert.ok("session" in own);
  assert.equal(own.session.id, SESSION_ID);
  assert.equal(own.session.user_id, OWNER.id);
});

test("diagnosticum/sessions: GET и finish чужой сессии — 404, update скоупится user_id", async () => {
  const state = setup({
    diagnosticum_sessions: [
      {
        id: SESSION_ID,
        user_id: OWNER.id,
        mode: "identify",
        section: "",
        timer_sec: null,
        status: "in_progress",
        score: null,
        correct_count: 0,
        total_count: 0,
        created_at: new Date().toISOString(),
        finished_at: null,
      },
    ],
    diagnosticum_attempts: [],
  });
  const { default: sessionsRoute } = await import("../src/routes/diagnosticum/sessions.ts");
  const app = new Hono();
  app.route("/diagnosticum", sessionsRoute);

  // Чужой студент не читает и не завершает сессию владельца.
  const foreignGet = await jsonRequest(app, `/diagnosticum/sessions/${SESSION_ID}`, {
    token: "other-token",
  });
  assert.equal(foreignGet.status, 404);
  assert.equal(foreignGet.body.error.code, "NOT_FOUND");

  const foreignFinish = await jsonRequest(app, `/diagnosticum/sessions/${SESSION_ID}/finish`, {
    method: "POST",
    token: "other-token",
    body: {},
  });
  assert.equal(foreignFinish.status, 404);
  assert.equal(state.tables.diagnosticum_sessions[0].status, "in_progress", "чужая сессия не завершена");
  assert.equal(
    state.calls.filter((call) => call.action === "update" && call.table === "diagnosticum_sessions").length,
    0,
  );

  // Владелец читает сессию и завершает её; UPDATE с id и user_id.
  const ownGet = await jsonRequest(app, `/diagnosticum/sessions/${SESSION_ID}`, {
    token: "owner-token",
  });
  assert.equal(ownGet.status, 200);
  assert.equal(ownGet.body.data.session_id, SESSION_ID);

  const ownFinish = await jsonRequest(app, `/diagnosticum/sessions/${SESSION_ID}/finish`, {
    method: "POST",
    token: "owner-token",
    body: {},
  });
  assert.equal(ownFinish.status, 200);
  assert.equal(ownFinish.body.data.status, "finished");
  assert.equal(state.tables.diagnosticum_sessions[0].status, "finished");

  const update = state.calls.find(
    (call) => call.action === "update" && call.table === "diagnosticum_sessions",
  );
  assert.ok(update, "сессия должна обновляться");
  assert.ok(
    update.filters.some((filter) => filter.column === "id" && filter.value === SESSION_ID),
    "UPDATE по id сессии",
  );
  assert.ok(
    update.filters.some((filter) => filter.column === "user_id" && filter.value === OWNER.id),
    "UPDATE скоупится user_id",
  );
});

test("content-changelog: публичный маршрут прикрыт лимитом частоты по IP", async () => {
  const state = setup({ questions: [], tests: [], materials: [] });
  const { default: changelog } = await import("../src/routes/content-changelog.ts");
  const app = new Hono();
  app.route("/", changelog);

  // Превышен лимит → 429 RATE_LIMITED, в БД не идём.
  state.rateAllowed = false;
  const limited = await jsonRequest(app, "/?weeks=1", {
    env: {},
  });
  assert.equal(limited.status, 429);
  assert.equal(limited.body.ok, false);
  assert.equal(limited.body.error.code, "RATE_LIMITED");
  assert.equal(state.rateCalls.length, 1);
  assert.match(state.rateCalls[0].key, /^changelog:/);
  assert.equal(state.rateCalls[0].limit, 60);
  assert.equal(state.rateCalls[0].windowSeconds, 60);

  // В пределах лимита → 200 с неделями.
  state.rateAllowed = true;
  const allowed = await jsonRequest(app, "/?weeks=1", { env: {} });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.body.ok, true);
  assert.equal(allowed.body.data.weeks.length, 1);

  // Маршрут зарегистрирован в общем index.ts — единственная проверка проводки,
  // которую нельзя выполнить без подъёма всего воркера.
  const index = await readFile(new URL("../src/index.ts", import.meta.url), "utf8");
  assert.match(index, /v1\.route\("\/content-changelog", contentChangelog\)/);
});
