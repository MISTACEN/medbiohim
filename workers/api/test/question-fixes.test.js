/**
 * У-773: «Предложить исправление» из вопроса (поле + значение + комментарий).
 *
 * Проверяется маршрут workers/api/src/routes/questions.ts:
 *   POST /questions/:id/suggest-fix — 401 без токена, 422 на неверные поля,
 *        201 на валидное тело (вставка в question_fixes со status='open').
 *   GET  /questions/:id/fixes       — только админ (403 иначе), список строк.
 *
 * Настоящий Hono, подменены только middleware/auth и lib/supabase.
 *
 * Run: node --test test/question-fixes.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

const { registerHooks } = await import("node:module");
const { Hono } = await import("hono");

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_FIXES__;
  if (!state.user) {
    return c.json({ ok: false, error: { code: "UNAUTHORIZED", message: "Требуется авторизация" }, requestId: "test" }, 401);
  }
  c.set("user", state.user);
  c.set("supabase", state.db);
  c.set("accessToken", "fake-access-token");
  await next();
}
export async function requireAdmin(c, next) {
  const state = globalThis.__MBH_FIXES__;
  if (!state.user) {
    return c.json({ ok: false, error: { code: "UNAUTHORIZED", message: "Требуется авторизация" }, requestId: "test" }, 401);
  }
  if (!state.admin) {
    return c.json({ ok: false, error: { code: "FORBIDDEN", message: "Требуются права администратора" }, requestId: "test" }, 403);
  }
  c.set("user", state.user);
  c.set("supabase", state.db);
  c.set("accessToken", "fake-access-token");
  await next();
}
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_FIXES__.db; }
export function createUserClient() { return globalThis.__MBH_FIXES__.db; }
export function isConfigured() { return true; }
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* обычный резолвер попробует сам */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/middleware/auth.ts")) {
      return { format: "module", shortCircuit: true, source: AUTH_STUB };
    }
    if (url.endsWith("/lib/supabase.ts")) {
      return { format: "module", shortCircuit: true, source: SUPABASE_STUB };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

const QUESTION_ID = "33333333-3333-4333-8333-333333333333";
const USER_ID = "11111111-1111-4111-8111-111111111111";
const NEW_ID = "22222222-2222-4222-8222-222222222222";

/** Фейковая база: пишет строки question_fixes в state.inserted, отдаёт state.fixes. */
function fakeDb(state) {
  return {
    from(table) {
      const query = {
        table,
        mode: "select",
        row: null,
        select() { return query; },
        insert(row) { query.mode = "insert"; query.row = row; return query; },
        eq() { return query; },
        order() { return query; },
        limit() { return query; },
        maybeSingle() {
          if (query.mode === "insert") {
            if (state.insertError) return Promise.resolve({ data: null, error: { message: "boom" } });
            state.inserted.push({ table: query.table, row: query.row });
            return Promise.resolve({ data: { id: NEW_ID }, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        },
        then(resolve, reject) {
          let payload;
          if (query.mode === "insert") {
            if (state.insertError) payload = { data: null, error: { message: "boom" } };
            else {
              state.inserted.push({ table: query.table, row: query.row });
              payload = { data: { id: NEW_ID }, error: null };
            }
          } else if (query.table === "question_fixes") {
            payload = { data: state.fixes || [], error: null };
          } else {
            payload = { data: [], error: null };
          }
          return Promise.resolve(payload).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

async function loadRoutes(state) {
  if (!state.db) state.db = fakeDb(state);
  globalThis.__MBH_FIXES__ = state;
  const { default: routes } = await import("../src/routes/question-fixes.ts");
  const app = new Hono();
  app.route("/api/v1/questions", routes);
  return app;
}

async function postFix(state, id, body) {
  const app = await loadRoutes(state);
  const response = await app.request(`/api/v1/questions/${id}/suggest-fix`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

async function getFixes(state, id) {
  const app = await loadRoutes(state);
  const response = await app.request(`/api/v1/questions/${id}/fixes`);
  return { status: response.status, body: await response.json() };
}

function freshState(overrides = {}) {
  return {
    user: { id: USER_ID, email: "student@example.test" },
    admin: false,
    inserted: [],
    fixes: [],
    insertError: false,
    ...overrides,
  };
}

test("POST suggest-fix: без токена — 401 и ничего не пишется", async () => {
  const state = freshState({ user: null });
  const { status, body } = await postFix(state, QUESTION_ID, { field: "text", proposed: "Новый текст" });
  assert.equal(status, 401);
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "UNAUTHORIZED");
  assert.equal(state.inserted.length, 0);
});

test("POST suggest-fix: 422 на неверное поле, пустое значение, option без номера и битый id", async () => {
  const state = freshState();
  const badField = await postFix(state, QUESTION_ID, { field: "secret", proposed: "x" });
  assert.equal(badField.status, 422);
  assert.equal(badField.body.error.code, "VALIDATION_ERROR");

  const noField = await postFix(state, QUESTION_ID, { proposed: "x" });
  assert.equal(noField.status, 422);

  const emptyProposed = await postFix(state, QUESTION_ID, { field: "text", proposed: "   " });
  assert.equal(emptyProposed.status, 422);

  const optionNoIndex = await postFix(state, QUESTION_ID, { field: "option", proposed: "Новый вариант" });
  assert.equal(optionNoIndex.status, 422);

  const optionBadIndex = await postFix(state, QUESTION_ID, { field: "option", optionIndex: -1, proposed: "x" });
  assert.equal(optionBadIndex.status, 422);

  const optionFloat = await postFix(state, QUESTION_ID, { field: "option", optionIndex: 1.5, proposed: "x" });
  assert.equal(optionFloat.status, 422);

  const badId = await postFix(state, "not-a-uuid", { field: "text", proposed: "x" });
  assert.equal(badId.status, 422);

  assert.equal(state.inserted.length, 0, "ни одна невалидная попытка не дошла до вставки");
});

test("POST suggest-fix: 201 на валидное тело, строка ложится в question_fixes со status=open", async () => {
  const state = freshState();
  const { status, body } = await postFix(state, QUESTION_ID, {
    field: "text",
    proposed: "  Уточнённая формулировка вопроса  ",
    comment: "  В текущей опечатка  ",
  });
  assert.equal(status, 201);
  assert.equal(body.ok, true);
  assert.equal(body.data.submitted, true);
  assert.equal(body.data.id, NEW_ID);
  assert.equal(state.inserted.length, 1);
  const { table, row } = state.inserted[0];
  assert.equal(table, "question_fixes");
  assert.equal(row.question_id, QUESTION_ID);
  assert.equal(row.user_id, USER_ID);
  assert.equal(row.field, "text");
  assert.equal(row.option_index, null);
  assert.equal(row.proposed, "Уточнённая формулировка вопроса");
  assert.equal(row.comment, "В текущей опечатка");
  assert.equal(row.status, "open");
});

test("POST suggest-fix: field=option сохраняет optionIndex, пустой комментарий — null", async () => {
  const state = freshState();
  const { status } = await postFix(state, QUESTION_ID, {
    field: "option",
    optionIndex: 2,
    proposed: "Аппарат Гольджи",
  });
  assert.equal(status, 201);
  const { row } = state.inserted[0];
  assert.equal(row.field, "option");
  assert.equal(row.option_index, 2);
  assert.equal(row.comment, null);
  assert.equal(row.status, "open");
});

test("POST suggest-fix: остальные поля (answer, explanation) принимаются", async () => {
  for (const field of ["answer", "explanation"]) {
    const state = freshState();
    const { status } = await postFix(state, QUESTION_ID, { field, proposed: "Значение" });
    assert.equal(status, 201, `field=${field} должен быть валиден`);
    assert.equal(state.inserted[0].row.field, field);
    assert.equal(state.inserted[0].row.option_index, null);
  }
});

test("POST suggest-fix: ошибка БД — 503 и честная ошибка", async () => {
  const state = freshState({ insertError: true });
  const { status, body } = await postFix(state, QUESTION_ID, { field: "text", proposed: "x" });
  assert.equal(status, 503);
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "DB_UNAVAILABLE");
});

test("GET fixes: не админу — 403, админу — 200 со списком, битый id — 422", async () => {
  const rows = [
    {
      id: NEW_ID,
      question_id: QUESTION_ID,
      user_id: USER_ID,
      field: "option",
      option_index: 2,
      proposed: "Аппарат Гольджи",
      comment: null,
      status: "open",
      created_at: "2026-12-20T10:00:00Z",
    },
  ];
  const student = freshState({ fixes: rows });
  const forbidden = await getFixes(student, QUESTION_ID);
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.body.error.code, "FORBIDDEN");

  const admin = freshState({ admin: true, fixes: rows });
  const ok = await getFixes(admin, QUESTION_ID);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ok, true);
  assert.equal(ok.body.data.items.length, 1);
  assert.equal(ok.body.data.items[0].field, "option");
  assert.equal(ok.body.data.items[0].option_index, 2);

  const badId = await getFixes(admin, "not-a-uuid");
  assert.equal(badId.status, 422);

  const noAuth = await getFixes(freshState({ user: null }), QUESTION_ID);
  assert.equal(noAuth.status, 401);
});

test("контракт: маршрут на месте, таблица и миграция с RLS, UI ходит через реестр", async () => {
  const route = await source("../src/routes/question-fixes.ts");
  assert.match(route, /fixes\.post\("\/:id\/suggest-fix", requireAuth/);
  assert.match(route, /fixes\.get\("\/:id\/fixes", requireAdmin/);
  assert.match(route, /\.from\("question_fixes"\)/);
  assert.match(route, /status: "open"/);
  // Роутер question-fixes смонтирован в index.ts рядом с questions (бюджет файла).
  const index = await source("../src/index.ts");
  assert.match(index, /import questionFixes from "\.\/routes\/question-fixes"/);
  assert.match(index, /v1\.route\("\/questions", gatedModule\("subjects", questionFixes\)\)/);

  const migration = await source("../../../database/migrations/20261220draft_question_fixes.sql");
  assert.match(migration, /create table if not exists public\.question_fixes/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /for insert to authenticated/);
  assert.match(migration, /user_id = auth\.uid\(\)/);
  assert.match(migration, /r\.code = 'admin'/);
  assert.match(migration, /grant select, insert on public\.question_fixes to authenticated/);

  const client = await source("../../../src/lib/api/content.ts");
  assert.match(client, /endpoints\.content\.questionSuggestFix\(questionId\)/);
  const component = await source("../../../src/components/SuggestFix.tsx");
  assert.match(component, /suggestQuestionFix\(questionId/);
  assert.match(component, /Предложить исправление/);
});
