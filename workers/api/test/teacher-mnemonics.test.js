/**
 * У-788: очередь мнемоник, предложенных ИИ — поведение роута, а не подстроки.
 *
 * Поднимаем настоящий Hono-роутер routes/teacher/mnemonics.ts с фейковым
 * Supabase и подменённым requireAuth. Проверяем:
 *  - студент не видит очередь и не может модерировать (403), но может
 *    предложить мнемонику (POST → pending, 201);
 *  - teacher/admin видит очередь, одобряет и публикует (published=true);
 *  - недопустимый переход → 422 INVALID_TRANSITION, чужой id → 404, кривой id → 422;
 *  - /mnemonics/published отдаёт только реально опубликованные (approved +
 *    проверяющий teacher/admin), черновики и «одобренные студентом» — нет;
 *  - хранилище — site_content с префиксом ключа mnemonic:proposal:.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const STUDENT = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.com" };
const TEACHER = { id: "22222222-2222-4222-8222-222222222222", email: "teacher@example.com" };
const PENDING_ID = "c1000000-0000-4000-8000-000000000001";
const DRAFT_ID = "c1000000-0000-4000-8000-000000000002";
const APPROVED_FAKE_ID = "c1000000-0000-4000-8000-000000000003";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_MNEMONICS__;
  c.set("user", state.user);
  c.set("accessToken", "fake-access-token");
  c.set("supabase", state.db);
  await next();
}
`;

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
  load(url, context, nextLoad) {
    if (url.endsWith("/middleware/auth.ts")) {
      return { format: "module", source: AUTH_STUB, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/* --------------------------- фейковый Supabase --------------------------- */

function likeToRegExp(pattern) {
  const escaped = String(pattern)
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/%/g, ".*")
    .replace(/_/g, ".");
  return new RegExp(`^${escaped}$`);
}

function makeDb(tables = {}) {
  const state = { user: STUDENT, db: null, calls: [] };

  const table = (name) => {
    const equals = {};
    const likes = [];
    let limit = null;
    let op = "select";
    let payload = null;
    let single = false;

    const builder = {
      select(_columns) { return builder; },
      eq(column, value) { equals[column] = String(value); return builder; },
      like(column, pattern) { likes.push([column, likeToRegExp(pattern)]); return builder; },
      limit(value) { limit = value; return builder; },
      insert(value) { op = "insert"; payload = value; return builder; },
      update(value) { op = "update"; payload = value; return builder; },
      maybeSingle() { single = true; return builder; },
      then(resolve, reject) { return execute().then(resolve, reject); },
    };

    function matches(row) {
      for (const [column, value] of Object.entries(equals)) {
        if (String(row[column]) !== value) return false;
      }
      for (const [column, re] of likes) {
        if (!re.test(String(row[column] ?? ""))) return false;
      }
      return true;
    }

    async function execute() {
      state.calls.push({ table: name, op });
      const cfg = tables[name] || { rows: [] };
      if (cfg.error) return { data: null, error: cfg.error };
      if (op === "insert") {
        cfg.rows = cfg.rows || [];
        cfg.rows.push({ ...payload });
        return { data: [payload], error: null };
      }
      if (op === "update") {
        const updated = [];
        for (const row of cfg.rows || []) {
          if (matches(row)) {
            Object.assign(row, payload);
            updated.push(row);
          }
        }
        return { data: updated, error: null };
      }
      let rows = (cfg.rows || []).filter(matches);
      if (limit != null) rows = rows.slice(0, limit);
      if (single) return { data: rows[0] ?? null, error: null };
      return { data: rows, error: null };
    }

    return builder;
  };

  state.db = { from: table };
  return state;
}

/* ------------------------------- фикстуры -------------------------------- */

function proposal(id, overrides = {}) {
  const now = "2026-12-25T10:00:00.000Z";
  return {
    id,
    text: "Мнемоника для проверки",
    question: "Понятие",
    status: "pending",
    source: "ai",
    createdBy: STUDENT.id,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function contentRow(item) {
  return { key: `mnemonic:proposal:${item.id}`, payload: item, updated_at: item.updatedAt };
}

function stateFor(user, { items = [], roles = [] } = {}) {
  const state = makeDb({
    site_content: { rows: items.map(contentRow) },
    user_roles: { rows: roles.map((code) => ({ user_id: user.id, roles: { code } })) },
  });
  state.user = user;
  return state;
}

async function request(state, method, path, body) {
  globalThis.__MBH_MNEMONICS__ = state;
  const { default: mnemonics } = await import("../src/routes/teacher/mnemonics.ts");
  const app = new Hono();
  app.route("/api/v1/teacher", mnemonics);
  const init = { method };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { "content-type": "application/json" };
  }
  const response = await app.request(`/api/v1/teacher${path}`, init, {});
  const json = await response.json();
  return { status: response.status, body: json };
}

/* --------------------------------- тесты --------------------------------- */

test("студент не видит очередь и не может модерировать (403)", async () => {
  const state = stateFor(STUDENT, { items: [proposal(PENDING_ID)], roles: ["student"] });

  const list = await request(state, "GET", "/mnemonics");
  assert.equal(list.status, 403, JSON.stringify(list.body));
  assert.equal(list.body.error.code, "FORBIDDEN");

  const patch = await request(state, "PATCH", `/mnemonics/${PENDING_ID}`, { action: "approve" });
  assert.equal(patch.status, 403, JSON.stringify(patch.body));
  assert.equal(patch.body.error.code, "FORBIDDEN");

  // Запись не изменилась: студент не мог её одобрить.
  const stored = state.db && (await state.db.from("site_content").select("key,payload").limit(10)).data;
  assert.equal(stored[0].payload.status, "pending");
});

test("студент предлагает мнемонику: 201, статус pending, ключ mnemonic:proposal:", async () => {
  const state = stateFor(STUDENT, { roles: ["student"] });

  const created = await request(state, "POST", "/mnemonics", {
    text: "Альфа-спираль: водородные связи каждые 4 остатка",
    question: "Структура белка",
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const item = created.body.data.item;
  assert.equal(item.status, "pending", "новое предложение сразу уходит на проверку");
  assert.equal(item.published, false, "до проверки не публикуется");
  assert.equal(item.question, "Структура белка");
  assert.equal(item.source, "user");
  assert.equal(item.reviewedBy, null);

  const rows = (await state.db.from("site_content").select("key,payload").limit(10)).data;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].key, `mnemonic:proposal:${item.id}`);
  assert.equal(rows[0].payload.createdBy, STUDENT.id);
});

test("валидация предложения: короткий текст и длинный вопрос — 422", async () => {
  const state = stateFor(STUDENT, { roles: ["student"] });

  const short = await request(state, "POST", "/mnemonics", { text: "аб" });
  assert.equal(short.status, 422);
  assert.equal(short.body.error.code, "VALIDATION_ERROR");

  const longQuestion = await request(state, "POST", "/mnemonics", {
    text: "Нормальный текст мнемоники",
    question: "я".repeat(301),
  });
  assert.equal(longQuestion.status, 422);
  assert.equal(longQuestion.body.error.code, "VALIDATION_ERROR");
});

test("teacher видит очередь: pending раньше draft, черновики и отклонённые тоже", async () => {
  const state = stateFor(TEACHER, {
    roles: ["teacher"],
    items: [
      proposal(DRAFT_ID, { status: "draft", updatedAt: "2026-12-25T12:00:00.000Z" }),
      proposal(PENDING_ID, { status: "pending", updatedAt: "2026-12-25T09:00:00.000Z" }),
      proposal(APPROVED_FAKE_ID, { status: "rejected", updatedAt: "2026-12-25T08:00:00.000Z" }),
    ],
  });

  const list = await request(state, "GET", "/mnemonics");
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.deepEqual(list.body.data.items.map((item) => item.id), [PENDING_ID, DRAFT_ID, APPROVED_FAKE_ID]);
});

test("teacher одобряет pending → approved и публикуется (published=true)", async () => {
  const state = stateFor(TEACHER, { roles: ["teacher"], items: [proposal(PENDING_ID)] });

  const approved = await request(state, "PATCH", `/mnemonics/${PENDING_ID}`, { action: "approve" });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const item = approved.body.data.item;
  assert.equal(item.status, "approved");
  assert.equal(item.reviewedBy, TEACHER.id);
  assert.equal(item.published, true, "approved + проверяющий teacher — публикуется");

  const stored = (await state.db.from("site_content").select("key,payload").limit(10)).data;
  assert.equal(stored[0].payload.status, "approved");
  assert.equal(stored[0].payload.reviewerRole, "teacher");
});

test("недопустимый переход — 422 INVALID_TRANSITION, кривой id — 422, чужой — 404", async () => {
  const state = stateFor(TEACHER, { roles: ["teacher"], items: [proposal(DRAFT_ID, { status: "draft" })] });

  const invalid = await request(state, "PATCH", `/mnemonics/${DRAFT_ID}`, { action: "approve" });
  assert.equal(invalid.status, 422, JSON.stringify(invalid.body));
  assert.equal(invalid.body.error.code, "INVALID_TRANSITION");

  const badId = await request(state, "PATCH", "/mnemonics/not-a-uuid", { action: "approve" });
  assert.equal(badId.status, 422);
  assert.equal(badId.body.error.code, "VALIDATION_ERROR");

  const missing = await request(state, "PATCH", `/mnemonics/${PENDING_ID}`, { action: "approve" });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, "NOT_FOUND");

  const badAction = await request(state, "PATCH", `/mnemonics/${DRAFT_ID}`, { action: "publish" });
  assert.equal(badAction.status, 422);
  assert.equal(badAction.body.error.code, "VALIDATION_ERROR");
});

test("/mnemonics/published: только approved с проверяющим teacher/admin", async () => {
  const state = stateFor(STUDENT, {
    roles: ["student"],
    items: [
      proposal(PENDING_ID, { status: "pending" }),
      proposal(DRAFT_ID, { status: "draft" }),
      // approved, но «проверил» студент — не публикуется
      proposal(APPROVED_FAKE_ID, { status: "approved", reviewedBy: STUDENT.id, reviewerRole: "student" }),
      proposal("c1000000-0000-4000-8000-000000000004", {
        status: "approved",
        reviewedBy: TEACHER.id,
        reviewerRole: "teacher",
      }),
    ],
  });

  const published = await request(state, "GET", "/mnemonics/published");
  assert.equal(published.status, 200, JSON.stringify(published.body));
  assert.deepEqual(
    published.body.data.items.map((item) => item.id),
    ["c1000000-0000-4000-8000-000000000004"],
  );
  assert.equal(published.body.data.items[0].published, true);
});

test("сбой БД — 503 DB_UNAVAILABLE, а не 500", async () => {
  const state = stateFor(TEACHER, { roles: ["teacher"] });
  state.db = { from: () => ({ select: () => ({ like: () => ({ limit: async () => ({ data: null, error: { message: "boom" } }) }) }) }) };

  const list = await request(state, "GET", "/mnemonics/published");
  assert.equal(list.status, 503, JSON.stringify(list.body));
  assert.equal(list.body.error.code, "DB_UNAVAILABLE");
});
