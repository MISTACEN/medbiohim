/**
 * У-610b (wave10, pack-87): scoped-проверки service-role в трёх местах
 * аудита docs/AUDIT-SERVICE-ROLE-2026-12-20.md (medium).
 *
 * Поднимаются настоящие роутеры и хелперы:
 *  - src/routes/trainers/mine-publication.ts (sync/withdraw/reset) + реальный
 *    middleware/auth.ts (requireAuth);
 *  - src/routes/trainers/04-mine.ts (PATCH/DELETE «Своих препаратов»);
 *  - src/routes/labs/03-session.ts + labs/shared.ts (labsQuery);
 *  - src/routes/trainers/03-image.ts (/feed/:id/images/:imageId).
 * Подменён только край lib/supabase.ts: bearer-токены, user/anon/service
 * клиенты — фейковые, поверх общего мини-Supabase в памяти.
 *
 * Проверяем поведение, а не текст исходника:
 *  - mine-publication: чужой cardId → 403 и ни одной записи в карточку;
 *    свой → 200; админ → 200; без сессии → 403 (fail closed);
 *  - 04-mine: правка своей карточки доезжает до атласа, чужая → 404;
 *  - labs: чужая сессия студенту → 404, своя → 200 (checkpoints/results),
 *    преподаватель чужую видит;
 *  - 03-image: публичный маршрут отдаёт файл только опубликованной
 *    неархивной карточки и только её собственный imageId (чужой → 404).
 *
 * Run: node --test test/service-role-scope.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { Hono } from "hono";

const USER_A = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "a@example.test" };
const USER_B = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", email: "b@example.test" };
const ADMIN = { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", email: "admin@example.test" };
const TEACHER = { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", email: "teacher@example.test" };

const TOKENS = {
  "token-a": USER_A,
  "token-b": USER_B,
  "token-admin": ADMIN,
  "token-teacher": TEACHER,
};

const PREP_A = "10000000-0000-4000-8000-000000000001";
const PREP_B = "10000000-0000-4000-8000-000000000002";
const CARD_A = "20000000-0000-4000-8000-000000000001";
const CARD_B = "20000000-0000-4000-8000-000000000002";
const CARD_DRAFT = "20000000-0000-4000-8000-000000000003";
const CARD_ARCH = "20000000-0000-4000-8000-000000000004";
const IMG_A = "30000000-0000-4000-8000-000000000001";
const IMG_B = "30000000-0000-4000-8000-000000000002";
const IMG_DRAFT = "30000000-0000-4000-8000-000000000003";
const IMG_ARCH = "30000000-0000-4000-8000-000000000004";
const SESSION_A = "40000000-0000-4000-8000-000000000001";
const SESSION_B = "40000000-0000-4000-8000-000000000002";
const CP_A = "50000000-0000-4000-8000-000000000001";
const CP_B = "50000000-0000-4000-8000-000000000002";
const RESULT_A = "60000000-0000-4000-8000-000000000001";
const FILE_A = "70000000-0000-4000-8000-000000000001";
const FILE_B = "70000000-0000-4000-8000-000000000002";
const CARD_EXT = "20000000-0000-4000-8000-000000000005";

const SUPABASE_STUB = `
export async function verifyBearerUser(_env, authorization) {
  const state = globalThis.__MBH_SCOPE__;
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const user = state.tokens[token];
  if (!user) return null;
  return { user, accessToken: token };
}
export function createUserClient(_env, accessToken) {
  return globalThis.__MBH_SCOPE__.userDb(accessToken);
}
export const authFetch = (input, init) => fetch(input, init);
export function createAnonClient() { return globalThis.__MBH_SCOPE__.anonDb(); }
export function createServiceClient() { return globalThis.__MBH_SCOPE__.serviceDb(); }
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
    // JSON-импорт воркера (trainers/shared.ts → histology-drive-index.json):
    // Node ESM требует import attribute, которого в TS-исходнике нет.
    if (url.endsWith(".json") && url.includes("/src/")) {
      const raw = readFileSync(fileURLToPath(url), "utf8").replace(/^\uFEFF/, "");
      return { format: "module", source: `export default ${raw};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/**
 * Мини-Supabase в памяти: select/update/insert/delete + eq/in/order/limit,
 * thenable и single/maybeSingle; schema(name) возвращает тот же клиент (нужен
 * labsQuery). RLS не эмулируется — скоуп обязан делать сам обработчик.
 */
function makeDb(state) {
  const tables = state.tables;
  const rowsOf = (table) => (tables[table] ||= []);

  function from(table) {
    const q = { table, op: "select", payload: null, filters: [], limit: null };

    function matched() {
      let out = rowsOf(q.table).filter((row) => q.filters.every((fn) => fn(row)));
      if (typeof q.limit === "number") out = out.slice(0, q.limit);
      return out;
    }

    function execute() {
      if (q.table === "user_roles") {
        const userId = q.filters.user_id;
        const roles = state.rolesByUser[userId] || [];
        return { data: roles.map((code) => ({ roles: { code } })), error: null, count: null };
      }
      if (q.op === "update") {
        const rows = matched();
        for (const row of rows) Object.assign(row, q.payload);
        return { data: rows.map((row) => ({ ...row })), error: null, count: rows.length };
      }
      if (q.op === "insert") {
        const incoming = Array.isArray(q.payload) ? q.payload : [q.payload];
        const inserted = incoming.map((row, index) => ({
          id: row.id || `row-${rowsOf(q.table).length}-${index}`,
          ...row,
        }));
        rowsOf(q.table).push(...inserted);
        return { data: inserted.map((row) => ({ ...row })), error: null, count: inserted.length };
      }
      if (q.op === "delete") {
        const rows = matched();
        tables[q.table] = rowsOf(q.table).filter((row) => !rows.includes(row));
        return { data: rows.map((row) => ({ ...row })), error: null, count: rows.length };
      }
      const out = matched().map((row) => ({ ...row }));
      return { data: out, error: null, count: out.length };
    }

    const first = () => {
      const result = execute();
      return Promise.resolve({ data: result.data?.[0] ?? null, error: result.error });
    };

    const api = {
      select(_columns, options) {
        void options;
        return api;
      },
      update(patch) {
        q.op = "update";
        q.payload = patch;
        return api;
      },
      insert(row) {
        q.op = "insert";
        q.payload = row;
        return api;
      },
      delete() {
        q.op = "delete";
        return api;
      },
      eq(column, value) {
        if (column === "user_id") q.filters.user_id = String(value);
        q.filters.push((row) => String(row?.[column]) === String(value));
        return api;
      },
      in(column, values) {
        const set = new Set((values || []).map(String));
        q.filters.push((row) => set.has(String(row?.[column])));
        return api;
      },
      order() {
        return api;
      },
      limit(value) {
        q.limit = value;
        return api;
      },
      maybeSingle: first,
      single: first,
      then(onFulfilled, onRejected) {
        return Promise.resolve(execute()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }

  return { from, schema: () => ({ from }) };
}

/** Свежее состояние на каждый тест. */
function setup({ rolesByUser = {} } = {}) {
  const tables = {
    user_preparations: [
      {
        id: PREP_A, user_id: USER_A.id, subject_slug: "histology", name: "Препарат A",
        organ: "орган", stain: "окраска", description: "описание A", image_url: null, file_id: null,
        created_at: "2026-12-01T00:00:00.000Z", submission_status: "approved", moderation_note: null,
        published_card_id: CARD_A,
      },
      {
        id: PREP_B, user_id: USER_B.id, subject_slug: "histology", name: "Препарат B",
        organ: "орган", stain: "окраска", description: "описание B", image_url: null, file_id: null,
        created_at: "2026-12-01T00:00:00.000Z", submission_status: "approved", moderation_note: null,
        published_card_id: CARD_B,
      },
    ],
    trainer_feed_cards: [
      { id: CARD_A, source_file_id: FILE_A, preparation: { name: "Препарат A", organ: "орган", stain: "окраска", description: "описание A", fileId: FILE_A }, is_published: true, is_archived: false, archived_at: null },
      { id: CARD_B, source_file_id: FILE_B, preparation: { name: "Препарат B", organ: "орган", stain: "окраска", description: "описание B", fileId: FILE_B }, is_published: true, is_archived: false, archived_at: null },
      { id: CARD_DRAFT, source_file_id: null, preparation: { name: "Черновик" }, is_published: false, is_archived: false, archived_at: null },
      { id: CARD_ARCH, source_file_id: null, preparation: { name: "Архив" }, is_published: true, is_archived: true, archived_at: "2026-12-01T00:00:00.000Z" },
      // Чужая опубликованная карточка без файла и без строки-ссылки: владельца нет.
      { id: CARD_EXT, source_file_id: null, preparation: { name: "Внешняя" }, is_published: true, is_archived: false, archived_at: null },
    ],
    files: [
      { id: FILE_A, uploaded_by: USER_A.id, object_key: "preparations/a.png", status: "active" },
      { id: FILE_B, uploaded_by: USER_B.id, object_key: "preparations/b.png", status: "active" },
    ],
    trainer_card_images: [
      { id: IMG_A, card_id: CARD_A, object_key: "trainers/card-a.png", external_url: null },
      { id: IMG_B, card_id: CARD_B, object_key: "trainers/card-b.png", external_url: null },
      { id: IMG_DRAFT, card_id: CARD_DRAFT, object_key: "trainers/draft.png", external_url: null },
      { id: IMG_ARCH, card_id: CARD_ARCH, object_key: "trainers/arch.png", external_url: null },
    ],
    lab_sessions: [
      { id: SESSION_A, user_id: USER_A.id, status: "in_progress", progress_pct: 10, metadata: {} },
      { id: SESSION_B, user_id: USER_B.id, status: "in_progress", progress_pct: 20, metadata: {} },
    ],
    laboratory_checkpoints: [
      { id: CP_A, session_id: SESSION_A, checkpoint_order: 1, max_points: 10 },
      { id: CP_B, session_id: SESSION_B, checkpoint_order: 1, max_points: 10 },
    ],
    laboratory_results: [
      { id: RESULT_A, checkpoint_id: CP_A, user_id: USER_A.id, score: 8, max_score: 10, is_correct: true, feedback: "ок", grading_status: "auto_graded" },
    ],
  };
  const state = {
    tokens: { ...TOKENS },
    rolesByUser: {
      [USER_A.id]: ["student"],
      [USER_B.id]: ["student"],
      [ADMIN.id]: ["admin"],
      [TEACHER.id]: ["teacher"],
      ...rolesByUser,
    },
    tables,
    userDb: () => makeDb(state),
    serviceDb: () => makeDb(state),
    anonDb: () => makeDb(state),
  };
  globalThis.__MBH_SCOPE__ = state;
  return state;
}

const statusFor = (scope) => (scope === "ok" ? 200 : scope === "forbidden" ? 403 : scope === "unavailable" ? 503 : 400);

let appsPromise = null;
async function compose() {
  if (!appsPromise) {
    appsPromise = (async () => {
      const { requireAuth } = await import("../src/middleware/auth.ts");
      const { syncPublishedCard, withdrawPublishedCard, resetPublicationAfterImageChange } = await import(
        "../src/routes/trainers/mine-publication.ts"
      );
      const { registerMineRoutes } = await import("../src/routes/trainers/04-mine.ts");
      const { registerImageRoutes } = await import("../src/routes/trainers/03-image.ts");
      const { registerSessionRoutes } = await import("../src/routes/labs/03-session.ts");

      // Хелперы mine-publication за auth-гардом: результат scope → HTTP-статус.
      const pub = new Hono();
      pub.post("/sync", requireAuth, async (c) => {
        const { row } = await c.req.json();
        const scope = await syncPublishedCard(c, row);
        return c.json({ scope }, statusFor(scope));
      });
      pub.post("/withdraw", requireAuth, async (c) => {
        const { cardId } = await c.req.json();
        const scope = await withdrawPublishedCard(c, cardId);
        return c.json({ scope }, statusFor(scope));
      });
      pub.post("/reset", requireAuth, async (c) => {
        const { row } = await c.req.json();
        const scope = await resetPublicationAfterImageChange(c, row);
        return c.json({ scope }, statusFor(scope));
      });
      // Вызов хелпера без сессии (условный будущий маршрут, забывший requireAuth).
      pub.post("/anon/sync", async (c) => {
        const { row } = await c.req.json();
        const scope = await syncPublishedCard(c, row);
        return c.json({ scope }, statusFor(scope));
      });

      const trainers = new Hono();
      registerMineRoutes(trainers);
      registerImageRoutes(trainers);

      const labs = new Hono();
      registerSessionRoutes(labs);

      const app = new Hono();
      app.route("/pub", pub);
      app.route("/trainers", trainers);
      app.route("/labs", labs);
      return app;
    })();
  }
  return appsPromise;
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
  const text = await response.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    /* не JSON (бинарник) */
  }
  return { status: response.status, body: parsed, headers: response.headers, text };
}

const card = (state, id) => state.tables.trainer_feed_cards.find((row) => row.id === id);
const prep = (state, id) => state.tables.user_preparations.find((row) => row.id === id);

test("mine-publication: чужой cardId → 403 без записи, свой → 200", async () => {
  const state = setup();

  // A пытается записать в карточку B, передав строку B.
  const foreignRow = await request("/pub/sync", {
    method: "POST",
    token: "token-a",
    body: { row: { id: PREP_B, published_card_id: CARD_B, name: "Взлом", organ: null, stain: null, description: null } },
  });
  assert.equal(foreignRow.status, 403);
  assert.equal(foreignRow.body.scope, "forbidden");
  assert.equal(card(state, CARD_B).preparation.name, "Препарат B");

  // A подставляет чужой cardId к своей строке (строка A опубликована в CARD_A).
  const foreignCardId = await request("/pub/sync", {
    method: "POST",
    token: "token-a",
    body: { row: { id: PREP_A, published_card_id: CARD_B, name: "Взлом", organ: null, stain: null, description: null } },
  });
  assert.equal(foreignCardId.status, 403);
  assert.equal(card(state, CARD_B).preparation.name, "Препарат B");

  // Без сессии хелпер тоже отказывает (fail closed).
  const anon = await request("/pub/anon/sync", {
    method: "POST",
    body: { row: { id: PREP_A, published_card_id: CARD_A, name: "Аноним", organ: null, stain: null, description: null } },
  });
  assert.equal(anon.status, 403);
  assert.equal(card(state, CARD_A).preparation.name, "Препарат A");

  // Своя карточка — 200, правка доезжает до атласа.
  const own = await request("/pub/sync", {
    method: "POST",
    token: "token-a",
    body: { row: { id: PREP_A, published_card_id: CARD_A, name: "Новое имя A", organ: "орган", stain: "окраска", description: "описание A" } },
  });
  assert.equal(own.status, 200);
  assert.equal(own.body.scope, "ok");
  assert.equal(card(state, CARD_A).preparation.name, "Новое имя A");
  assert.equal(card(state, CARD_B).preparation.name, "Препарат B");
});

test("mine-publication: withdraw/reset чужой карточки → 403, своей → 200, админ → 200", async () => {
  const state = setup();

  const foreignWithdraw = await request("/pub/withdraw", { method: "POST", token: "token-a", body: { cardId: CARD_B } });
  assert.equal(foreignWithdraw.status, 403);
  assert.equal(card(state, CARD_B).is_published, true);
  assert.equal(card(state, CARD_B).is_archived, false);

  const foreignReset = await request("/pub/reset", {
    method: "POST",
    token: "token-a",
    body: { row: { id: PREP_B, published_card_id: CARD_B, name: "x", organ: null, stain: null, description: null } },
  });
  assert.equal(foreignReset.status, 403);
  assert.equal(card(state, CARD_B).is_published, true);
  assert.equal(prep(state, PREP_B).submission_status, "approved");
  assert.equal(prep(state, PREP_B).published_card_id, CARD_B);

  // Своя карточка снимается: архив + черновик.
  const ownReset = await request("/pub/reset", {
    method: "POST",
    token: "token-a",
    body: { row: { id: PREP_A, published_card_id: CARD_A, name: "x", organ: null, stain: null, description: null } },
  });
  assert.equal(ownReset.status, 200);
  assert.equal(card(state, CARD_A).is_published, false);
  assert.equal(card(state, CARD_A).is_archived, true);
  assert.equal(prep(state, PREP_A).submission_status, "draft");
  assert.equal(prep(state, PREP_A).published_card_id, null);

  // Админ распоряжается чужой публикацией.
  const adminWithdraw = await request("/pub/withdraw", { method: "POST", token: "token-admin", body: { cardId: CARD_B } });
  assert.equal(adminWithdraw.status, 200);
  assert.equal(card(state, CARD_B).is_published, false);
  assert.equal(card(state, CARD_B).is_archived, true);

  // Ни ссылки, ни своего файла у карточки нет — обычному пользователю отказ.
  const unowned = await request("/pub/withdraw", { method: "POST", token: "token-a", body: { cardId: CARD_EXT } });
  assert.equal(unowned.status, 403);
  assert.equal(card(state, CARD_EXT).is_published, true);
  assert.equal(card(state, CARD_EXT).is_archived, false);
});

test("04-mine: правка своей карточки доезжает до атласа, чужая → 404", async () => {
  const state = setup();

  const own = await request(`/trainers/feed/mine/${PREP_A}`, { method: "PATCH", token: "token-a", body: { name: "Обновлённый A" } });
  assert.equal(own.status, 200);
  assert.equal(card(state, CARD_A).preparation.name, "Обновлённый A");
  assert.equal(card(state, CARD_B).preparation.name, "Препарат B");

  const foreign = await request(`/trainers/feed/mine/${PREP_A}`, { method: "PATCH", token: "token-b", body: { name: "Взлом B" } });
  assert.equal(foreign.status, 404);
  assert.equal(prep(state, PREP_A).name, "Обновлённый A");
  assert.equal(card(state, CARD_A).preparation.name, "Обновлённый A");

  // Новый снимок после одобрения снимает публикацию (своя карточка).
  const reset = await request(`/trainers/feed/mine/${PREP_A}`, {
    method: "PATCH",
    token: "token-a",
    body: { image_url: "/library/new-image.png" },
  });
  assert.equal(reset.status, 200);
  assert.equal(card(state, CARD_A).is_published, false);
  assert.equal(card(state, CARD_A).is_archived, true);
  assert.equal(prep(state, PREP_A).submission_status, "draft");
  assert.equal(prep(state, PREP_A).published_card_id, null);

  // B не может удалить карточку A (и тронуть её публикацию).
  const foreignDelete = await request(`/trainers/feed/mine/${PREP_B}`, { method: "DELETE", token: "token-a" });
  assert.equal(foreignDelete.status, 404);
  assert.equal(card(state, CARD_B).is_published, true);
  assert.equal(prep(state, PREP_B).submission_status, "approved");

  // Своя карточка B удаляется и снимает публикацию B.
  const ownDelete = await request(`/trainers/feed/mine/${PREP_B}`, { method: "DELETE", token: "token-b" });
  assert.equal(ownDelete.status, 200);
  assert.equal(card(state, CARD_B).is_published, false);
  assert.equal(card(state, CARD_B).is_archived, true);
});

test("labs: чужая сессия студенту → 404, своя → 200, преподаватель видит чужую", async () => {
  setup();

  const foreign = await request(`/labs/${SESSION_B}`, { token: "token-a" });
  assert.equal(foreign.status, 404);
  assert.equal(foreign.body.data, undefined);

  const own = await request(`/labs/${SESSION_A}`, { token: "token-a" });
  assert.equal(own.status, 200);
  assert.equal(own.body.data.session.id, SESSION_A);
  assert.equal(own.body.data.checkpoints.length, 1);
  assert.equal(own.body.data.checkpoints[0].id, CP_A);
  assert.equal(own.body.data.checkpoints[0].has_result, true);
  assert.equal(own.body.data.checkpoints[0].score, 8);

  const staff = await request(`/labs/${SESSION_B}`, { token: "token-teacher" });
  assert.equal(staff.status, 200);
  assert.equal(staff.body.data.session.id, SESSION_B);
  assert.equal(staff.body.data.checkpoints[0].id, CP_B);
});

test("03-image: публичный маршрут отдаёт только файл опубликованной неархивной карточки (imageId scoped)", async () => {
  setup();

  // Чужой imageId (принадлежит CARD_B) в URL карточки A → 404.
  const foreignImage = await request(`/trainers/feed/${CARD_A}/images/${IMG_B}`);
  assert.equal(foreignImage.status, 404);
  assert.equal(foreignImage.body.error.code, "NOT_FOUND");

  // Черновик и архив наружу не отдаются.
  const draft = await request(`/trainers/feed/${CARD_DRAFT}/images/${IMG_DRAFT}`);
  assert.equal(draft.status, 404);
  const archived = await request(`/trainers/feed/${CARD_ARCH}/images/${IMG_ARCH}`);
  assert.equal(archived.status, 404);

  // Невалидный imageId отсекается до похода в БД.
  const badId = await request(`/trainers/feed/${CARD_A}/images/not-a-uuid`);
  assert.equal(badId.status, 404);

  // Свой imageId опубликованной карточки → 200 (бинарник из публичного Blob).
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { "content-type": "image/png" } });
  try {
    const own = await request(`/trainers/feed/${CARD_A}/images/${IMG_A}`);
    assert.equal(own.status, 200);
    assert.equal(own.headers.get("x-mbh-image-resolver"), "public-blob");
    assert.equal(own.headers.get("content-type"), "image/png");
  } finally {
    globalThis.fetch = realFetch;
  }
});
