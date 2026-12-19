/**
 * pack-63 (M3): снятие карантина сообщества.
 *
 * Ревью pack-57: `hidden_at` никто не сбрасывал, а GET /admin/reports не
 * отдавал hidden_at — админ не видел, что пост скрыт, и не мог вернуть его
 * в ленту. Тест проверяет и контракт по исходникам, и поведение настоящего
 * Hono-роута с фейковым Supabase.
 */
import { readCommunityDomain } from "./community-source.js";
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const HIDDEN_POST = "b1000000-0000-4000-8000-000000000001";
const VISIBLE_POST = "b1000000-0000-4000-8000-000000000002";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_UNHIDE__;
  c.set("user", state.user);
  c.set("accessToken", "fake-access-token");
  c.set("supabase", state.db);
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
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

test("M3: исходники — очередь отдаёт hidden_at/hidden, есть админский unhide", async () => {
  const routes = await readCommunityDomain();

  // Очередь жалоб читает hidden_at и is_deleted у поста.
  assert.match(routes, /\.from\("community_posts"\)\.select\("id,title,hidden_at,is_deleted"\)/);

  // Экшен снятия карантина — рядом с админскими действиями, под requireAdmin.
  assert.match(routes, /community\.patch\("\/admin\/posts\/:id\/unhide", requireAdmin/);
  assert.match(routes, /\.update\(\{ hidden_at: null \}\)/);
  assert.match(routes, /\.eq\("id", postId\)/);
  assert.match(routes, /\.not\("hidden_at", "is", null\)/);
});

function fakeDb({ posts, reports }) {
  const state = { user: { id: ADMIN, email: "admin@example.com" }, updates: [], reports, posts };
  const exec = (q) => {
    if (q.table === "community_reports" && q.action === "select") {
      return { data: state.reports.map((row) => ({ ...row })), error: null };
    }
    if (q.table === "users") return { data: [], error: null };
    if (q.table === "community_posts") {
      let rows = state.posts;
      for (const f of q.filters) {
        if (f.kind === "in") rows = rows.filter((row) => f.vals.map(String).includes(String(row[f.col])));
      }
      if (q.action === "update") {
        for (const f of q.filters) {
          if (f.kind === "eq") rows = rows.filter((row) => String(row[f.col]) === String(f.val));
          if (f.kind === "not" && f.col === "hidden_at" && f.val === null) {
            rows = rows.filter((row) => row.hidden_at !== null && row.hidden_at !== undefined);
          }
        }
        if (!rows.length) return { data: null, error: null };
        for (const row of rows) Object.assign(row, q.payload);
        state.updates.push({ payload: q.payload, count: rows.length });
        return { data: q.single ? { id: rows[0].id } : rows.map((row) => ({ ...row })), error: null };
      }
      return { data: rows.map((row) => ({ ...row })), error: null };
    }
    return { data: [], error: null };
  };
  const table = (name) => {
    const q = { table: name, action: "select", filters: [], payload: null, single: false };
    const builder = {
      select() { return builder; },
      update(payload) { q.action = "update"; q.payload = payload; return builder; },
      eq(col, val) { q.filters.push({ kind: "eq", col, val }); return builder; },
      is(col, val) { q.filters.push({ kind: "is", col, val }); return builder; },
      not(col, op, val) { q.filters.push({ kind: "not", col, op, val }); return builder; },
      in(col, vals) { q.filters.push({ kind: "in", col, vals }); return builder; },
      order() { return builder; },
      limit() { return builder; },
      maybeSingle() { q.single = true; return Promise.resolve(exec(q)); },
      then(resolve, reject) { return Promise.resolve(exec(q)).then(resolve, reject); },
    };
    return builder;
  };
  state.db = { from: table };
  return state;
}

async function composeApp(state) {
  globalThis.__MBH_UNHIDE__ = state;
  const { registerAdminReportRoutes } = await import("../src/routes/community/04-admin-reports.ts");
  const app = new Hono();
  registerAdminReportRoutes(app);
  return app;
}

test("M3: PATCH /admin/posts/:id/unhide сбрасывает hidden_at и возвращает пост в ленту", async () => {
  const state = fakeDb({
    reports: [],
    posts: [
      { id: HIDDEN_POST, title: "Скрытый", hidden_at: "2026-12-19T10:00:00.000Z", is_deleted: false },
      { id: VISIBLE_POST, title: "Видимый", hidden_at: null, is_deleted: false },
    ],
  });
  const app = await composeApp(state);

  const response = await app.request(`/admin/posts/${HIDDEN_POST}/unhide`, { method: "PATCH" }, {});
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.ok, true);
  assert.equal(state.posts[0].hidden_at, null, "hidden_at сброшен");
  assert.deepEqual(state.updates[0].payload, { hidden_at: null });
  // Мягкое удаление не трогаем.
  assert.equal(state.posts[0].is_deleted, false);

  // Повторный вызов: пост уже не скрыт → 404.
  const again = await app.request(`/admin/posts/${HIDDEN_POST}/unhide`, { method: "PATCH" }, {});
  assert.equal(again.status, 404);
});

test("M3: unhide несуществующего/видимого поста — 404, невалидный id — 422", async () => {
  const state = fakeDb({
    reports: [],
    posts: [{ id: VISIBLE_POST, title: "Видимый", hidden_at: null, is_deleted: false }],
  });
  const app = await composeApp(state);

  const missing = await app.request(`/admin/posts/${HIDDEN_POST}/unhide`, { method: "PATCH" }, {});
  assert.equal(missing.status, 404);
  assert.equal(state.updates.length, 0);

  const invalid = await app.request("/admin/posts/not-a-uuid/unhide", { method: "PATCH" }, {});
  assert.equal(invalid.status, 422);
  assert.equal(state.updates.length, 0);
});

test("M3: GET /admin/reports показывает hidden и hidden_at скрытого поста", async () => {
  const state = fakeDb({
    posts: [
      { id: HIDDEN_POST, title: "Скрытый", hidden_at: "2026-12-19T10:00:00.000Z", is_deleted: false },
      { id: VISIBLE_POST, title: "Видимый", hidden_at: null, is_deleted: false },
    ],
    reports: [
      { id: "c1000000-0000-4000-8000-000000000001", post_id: HIDDEN_POST, reporter_user_id: ADMIN, reason: "спам", status: "open", created_at: "2026-12-19T09:00:00.000Z", resolved_at: null },
      { id: "c1000000-0000-4000-8000-000000000002", post_id: VISIBLE_POST, reporter_user_id: ADMIN, reason: "оффтоп", status: "open", created_at: "2026-12-19T09:05:00.000Z", resolved_at: null },
    ],
  });
  const app = await composeApp(state);

  const response = await app.request("/admin/reports", { method: "GET" }, {});
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.items.length, 2);
  const hidden = body.data.items.find((item) => item.post_id === HIDDEN_POST);
  const visible = body.data.items.find((item) => item.post_id === VISIBLE_POST);
  assert.equal(hidden.hidden, true);
  assert.equal(hidden.is_hidden, true);
  assert.equal(hidden.hidden_at, "2026-12-19T10:00:00.000Z");
  assert.equal(visible.hidden, false);
  assert.equal(visible.is_hidden, false);
  assert.equal(visible.hidden_at, null);
});
