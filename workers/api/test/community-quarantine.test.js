/**
 * У-750: поведенческие проверки карантина сообщества.
 *
 * Поднимается настоящий роутер `src/routes/community.ts` (все четыре файла
 * маршрутов) вместе с настоящим `middleware/auth.ts`. Подменён только край
 * `lib/supabase.ts` — проверка токена и клиенты БД фейковые, как в
 * `trainer-atlas-guard.test.js`.
 *
 * Сценарии:
 *  - 1-я и 2-я открытые жалобы → RPC вызывается, возвращает false, пост виден;
 *  - 3-я жалоба → RPC скрывает пост (hidden_at), ответ quarantined:true,
 *    уведомления автору и модераторам;
 *  - GET /posts не отдаёт скрытые и удалённые посты;
 *  - скрытый пост для публичного маршрута — 404 с кодом HIDDEN.
 *
 * Run: node --test test/community-quarantine.test.js
 */
import { readCommunityDomain } from "./community-source.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const AUTHOR = { id: "11111111-1111-4111-8111-111111111111", email: "author@example.test" };
const REPORTERS = [
  { id: "22222222-2222-4222-8222-222222222222", email: "r1@example.test" },
  { id: "33333333-3333-4333-8333-333333333333", email: "r2@example.test" },
  { id: "44444444-4444-4444-8444-444444444444", email: "r3@example.test" },
];
const MODERATOR = { id: "55555555-5555-4555-8555-555555555555", email: "mod@example.test" };
const POST_ID = "66666666-6666-4666-8666-666666666666";

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_COMMUNITY__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const user = state.tokens[token];
  if (!user) return null;
  return { user, accessToken: token };
}
export function createUserClient(_env, _accessToken) {
  return globalThis.__MBH_COMMUNITY__.db;
}
export function createServiceClient() {
  return globalThis.__MBH_COMMUNITY__.db;
}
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

let nextId = 0;
const newId = () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(++nextId).padStart(12, "0")}`;

/** Мини-клиент Supabase: filters eq/is/in, order/limit, insert/update, single, rpc. */
function makeDb(state) {
  const rows = (table) => (state.tables[table] ||= []);

  function from(table) {
    const query = { table, filters: [], limit: null, action: "select", pending: null, patch: null };

    function matched() {
      let out = rows(table).slice();
      for (const filter of query.filters) {
        if (filter.type === "eq") {
          out = out.filter((row) => String(row?.[filter.column]) === String(filter.value));
        } else if (filter.type === "is") {
          out = out.filter((row) => {
            const value = row?.[filter.column];
            return filter.value === null ? value === null || value === undefined : value === filter.value;
          });
        } else if (filter.type === "in") {
          const set = new Set(filter.values.map((value) => String(value)));
          out = out.filter((row) => set.has(String(row?.[filter.column])));
        }
      }
      return typeof query.limit === "number" ? out.slice(0, query.limit) : out;
    }

    function execute() {
      if (query.action === "insert") {
        const inserted = (Array.isArray(query.pending) ? query.pending : [query.pending]).map((row) => ({
          id: row.id ?? newId(),
          status: "open",
          created_at: new Date().toISOString(),
          ...row,
        }));
        rows(table).push(...inserted);
        return { data: inserted, error: null };
      }
      if (query.action === "update") {
        const target = matched();
        for (const row of target) Object.assign(row, query.patch);
        return { data: target, error: null };
      }
      return { data: matched(), error: null };
    }

    const api = {
      select() {
        return api;
      },
      insert(row) {
        query.action = "insert";
        query.pending = row;
        return api;
      },
      update(patch) {
        query.action = "update";
        query.patch = patch;
        return api;
      },
      eq(column, value) {
        query.filters.push({ type: "eq", column, value });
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

  return {
    from,
    async rpc(name, params) {
      if (name !== "community_quarantine_if_threshold") return { data: null, error: { message: "unknown rpc" } };
      state.rpcCalls.push({ name, params });
      const openReports = rows("community_reports").filter(
        (row) => String(row.post_id) === String(params.p_post_id) && row.status === "open",
      );
      if (openReports.length < Number(params.p_threshold)) return { data: false, error: null };
      const post = rows("community_posts").find((row) => String(row.id) === String(params.p_post_id));
      if (!post || post.hidden_at) return { data: false, error: null };
      post.hidden_at = new Date().toISOString();
      return { data: true, error: null };
    },
  };
}

function setup({ posts = [], reports = [] } = {}) {
  const tables = {
    community_posts: posts.map((post) => ({ is_deleted: false, hidden_at: null, group_id: null, ...post })),
    community_reports: reports.map((report) => ({ ...report })),
    community_comments: [],
    users: [
      { id: AUTHOR.id, full_name: "Автор", avatar_key: null },
      ...REPORTERS.map((user, index) => ({ id: user.id, full_name: `Студент ${index + 1}`, avatar_key: null })),
      { id: MODERATOR.id, full_name: "Модератор", avatar_key: null },
    ],
    roles: [
      { id: "role-moderator", code: "moderator" },
      { id: "role-admin", code: "admin" },
    ],
    user_roles: [
      { user_id: MODERATOR.id, role_id: "role-moderator" },
    ],
    notifications: [],
    group_memberships: [],
  };
  const state = {
    tokens: {
      "author-token": AUTHOR,
      "reporter-1": REPORTERS[0],
      "reporter-2": REPORTERS[1],
      "reporter-3": REPORTERS[2],
      "moderator-token": MODERATOR,
    },
    tables,
    rpcCalls: [],
  };
  state.db = makeDb(state);
  globalThis.__MBH_COMMUNITY__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: community } = await import("../src/routes/community.ts");
    const app = new Hono();
    app.route("/community", community);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

async function request(path, { method = "GET", token, body } = {}) {
  const app = await compose();
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await app.request(
    path,
    { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) },
    {},
  );
  return { status: response.status, body: await response.json() };
}

test("У-750: 3-я открытая жалоба вызывает RPC карантина, 1-я и 2-я — нет", async () => {
  const state = setup({
    posts: [{ id: POST_ID, author_id: AUTHOR.id, title: "Пост", body: "текст" }],
  });

  // 1-я жалоба: порог не достигнут, RPC вернул false, пост на месте.
  const first = await request(`/community/posts/${POST_ID}/report`, {
    method: "POST",
    token: "reporter-1",
    body: { reason: "спам" },
  });
  assert.equal(first.status, 201);
  assert.equal(first.body.ok, true);
  assert.equal(first.body.data.quarantined, false);
  assert.equal(state.tables.community_posts[0].hidden_at, null);
  assert.equal(state.tables.community_posts[0].visible !== true, true);
  assert.equal(state.tables.notifications.length, 0);

  // 2-я жалоба: всё ещё ниже порога 3.
  const second = await request(`/community/posts/${POST_ID}/report`, {
    method: "POST",
    token: "reporter-2",
    body: { reason: "оскорбление" },
  });
  assert.equal(second.status, 201);
  assert.equal(second.body.data.quarantined, false);
  assert.equal(state.tables.community_posts[0].hidden_at, null);

  // RPC вызывался после каждой вставки жалобы с порогом 3.
  assert.equal(state.rpcCalls.length, 2);
  assert.equal(state.rpcCalls[0].params.p_post_id, POST_ID);
  assert.equal(state.rpcCalls[0].params.p_threshold, 3);

  // 3-я жалоба: порог достигнут — RPC (заглушка повторяет SQL-функцию)
  // скрывает пост и возвращает true.
  const third = await request(`/community/posts/${POST_ID}/report`, {
    method: "POST",
    token: "reporter-3",
    body: { reason: "дубликат" },
  });
  assert.equal(third.status, 201);
  assert.equal(third.body.data.quarantined, true);
  assert.ok(state.tables.community_posts[0].hidden_at, "пост скрыт после 3-й жалобы");
  assert.equal(state.rpcCalls.length, 3);

  // Уведомления: автору и модератору (роль moderator), без дублей.
  const recipients = state.tables.notifications.map((row) => row.user_id).sort();
  assert.deepEqual(recipients, [AUTHOR.id, MODERATOR.id].sort());
  assert.ok(state.tables.notifications.every((row) => row.kind === "moderation"));
});

test("У-750: лента GET /posts не включает скрытые и удалённые посты", async () => {
  const visibleId = "77777777-7777-4777-8777-777777777777";
  const hiddenId = "88888888-8888-4888-8888-888888888888";
  const deletedId = "99999999-9999-4999-8999-999999999999";
  setup({
    posts: [
      { id: visibleId, author_id: AUTHOR.id, title: "Видимый", body: "a" },
      { id: hiddenId, author_id: AUTHOR.id, title: "Скрытый", body: "b", hidden_at: new Date().toISOString() },
      { id: deletedId, author_id: AUTHOR.id, title: "Удалённый", body: "c", is_deleted: true },
    ],
  });

  const feed = await request("/community/posts", { token: "author-token" });
  assert.equal(feed.status, 200);
  assert.equal(feed.body.ok, true);
  const ids = feed.body.data.items.map((item) => item.id);
  assert.deepEqual(ids, [visibleId]);
});

test("У-750: скрытый пост для публичного маршрута — 404 HIDDEN", async () => {
  const hiddenId = "88888888-8888-4888-8888-888888888888";
  setup({
    posts: [
      {
        id: hiddenId,
        author_id: AUTHOR.id,
        title: "Скрытый",
        body: "b",
        hidden_at: new Date().toISOString(),
      },
    ],
  });

  // Маршрута GET /posts/:id в домене нет; публичный доступ к посту идёт через
  // assertPostAccess — проверяем на комментариях (тот же контракт 404 HIDDEN).
  const comments = await request(`/community/posts/${hiddenId}/comments`, { token: "author-token" });
  assert.equal(comments.status, 404);
  assert.equal(comments.body.ok, false);
  assert.equal(comments.body.error.code, "HIDDEN");

  // Жалоба на скрытый пост — тоже 404 HIDDEN, а не повторное скрытие.
  const report = await request(`/community/posts/${hiddenId}/report`, {
    method: "POST",
    token: "reporter-1",
    body: { reason: "спам" },
  });
  assert.equal(report.status, 404);
  assert.equal(report.body.error.code, "HIDDEN");
});

test("У-750: миграция карантина идемпотентна, RLS не ослабляет, RPC security definer", async () => {
  const migration = await readFile(
    new URL("../../../database/migrations/20261219230000_community_quarantine.sql", import.meta.url),
    "utf8",
  );

  // Колонка и индекс добавляются идемпотентно.
  assert.match(migration, /alter table public\.community_posts\s+add column if not exists hidden_at timestamptz/);
  assert.match(migration, /create index if not exists community_posts_visible_idx/);
  assert.match(migration, /where hidden_at is null and is_deleted = false/);

  // RPC: считает открытые жалобы, скрывает только при достижении порога 3.
  assert.match(migration, /create or replace function public\.community_quarantine_if_threshold/);
  assert.match(migration, /p_threshold integer default 3/);
  assert.match(migration, /from public\.community_reports r[\s\S]{0,120}r\.status = 'open'/);
  assert.match(migration, /if v_reports < v_threshold then\s+return false;/);
  assert.match(migration, /set hidden_at = now\(\)/);
  assert.match(migration, /and p\.hidden_at is null/);

  // RPC выполняется под definer, но с закрытым search_path и проверкой вызывающего.
  assert.match(migration, /security definer/);
  assert.match(migration, /set search_path = ''/);
  assert.match(migration, /r\.reporter_user_id = auth\.uid\(\)/);

  // Права на функцию не выданы anon/public.
  assert.match(migration, /revoke all on function public\.community_quarantine_if_threshold\(uuid, integer\) from public, anon/);
  assert.match(migration, /grant execute on function public\.community_quarantine_if_threshold\(uuid, integer\) to authenticated/);

  // RLS существующих таблиц не ослабляется: политики не снимаются и не отключаются.
  assert.doesNotMatch(migration, /disable row level security/i);
  assert.doesNotMatch(migration, /drop policy/i);
  assert.doesNotMatch(migration, /create policy/i);
});
