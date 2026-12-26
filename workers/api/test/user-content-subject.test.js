/**
 * OS-CAT-04: пользовательский контент → предмет / позиция плана (subject_id).
 *
 * Поднимаются настоящие Hono-роутеры:
 *   • my-lectures.ts, my-questions.ts (site_content:lectures / :user_questions);
 *   • card-packs (01-list, 02-crud, 03-import);
 *   • own-quiz.ts.
 * Подменены только края: requireAuth (фиктивный автор), lib/supabase (фейковая
 * база в памяти), lib/ai-usage и integrations/.../ai-chat.js (для own-quiz).
 * Проверяется поведение:
 *   • subject_id принимается при создании/правке и сохраняется;
 *   • мусор вместо UUID — 422 до записи;
 *   • список фильтруется по ?subject_id= и в выдаче есть subject_id;
 *   • правка вопроса не перезаписывает чужие служебные поля.
 *
 * Run: node --test test/user-content-subject.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "author@example.test" };
const OTHER = "22222222-2222-4222-8222-222222222222";
const SUBJ_A = "a1000000-0000-4000-8000-000000000001";
const SUBJ_B = "a1000000-0000-4000-8000-000000000002";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_SUBJECT__;
  c.set("user", state.user);
  c.set("accessToken", "fake-access-token");
  c.set("supabase", state.db);
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_SUBJECT__.db; }
export function createUserClient() { return globalThis.__MBH_SUBJECT__.db; }
export function isConfigured() { return true; }
export async function verifyBearerUser() { return null; }
`;

const AI_USAGE_STUB = `
export async function aiDailyQuota() { return { allowed: true, limit: 10, used: 1, remaining: 9 }; }
export function aiQuotaMessage() { return "Дневной лимит исчерпан"; }
export async function logAiQuotaRejection() {}
export async function withAiCall(_env, _meta, fn) { return fn(); }
`;

const AI_CHAT_STUB = `
export async function generateAiCompletion() {
  return {
    model: "stub-model",
    content: JSON.stringify({
      questions: [
        { text: "Какой органоид отвечает за дыхание?", options: [{ label: "Митохондрия", correct: true }, { label: "Рибосома", correct: false }], explanation: "В тексте" },
        { text: "Где синтезируется белок?", options: [{ label: "Рибосома", correct: true }, { label: "Лизосома", correct: false }], explanation: "В тексте" },
      ],
    }),
  };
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
    if (url.endsWith("/middleware/auth.ts")) return { format: "module", source: AUTH_STUB, shortCircuit: true };
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    if (url.endsWith("/lib/ai-usage.ts")) return { format: "module", source: AI_USAGE_STUB, shortCircuit: true };
    if (url.endsWith("/ai-chat.js")) return { format: "module", source: AI_CHAT_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

let idCounter = 0;
function newId() {
  idCounter += 1;
  return `f0000000-0000-4000-8000-${String(idCounter).padStart(12, "0")}`;
}

/**
 * Мини-клиент Supabase в памяти: select/eq/order/limit/maybeSingle/single,
 * insert (строка или массив), update(...).eq(...). У insert с .select() строки
 * возвращаются с присвоенным id.
 */
function makeDb(tables) {
  function from(table) {
    const list = () => (tables[table] ||= []);
    const query = { table, filters: [], orders: [], limit: null, mode: "select", payload: null };

    function matched() {
      let rows = list().slice();
      for (const [column, value] of query.filters) {
        rows = rows.filter((row) => String(row?.[column] ?? "") === String(value));
      }
      return rows;
    }

    function execute() {
      if (query.mode === "insert") {
        const rows = (Array.isArray(query.payload) ? query.payload : [query.payload]).map((row) => ({
          id: row?.id ?? newId(),
          ...row,
        }));
        for (const row of rows) list().push(row);
        return { data: rows, error: null, count: rows.length };
      }
      if (query.mode === "update") {
        const rows = matched();
        for (const row of rows) Object.assign(row, query.payload);
        return { data: rows, error: null, count: rows.length };
      }
      let rows = matched();
      for (const { column, ascending } of [...query.orders].reverse()) {
        rows.sort((a, b) => {
          const left = String(a?.[column] ?? "");
          const right = String(b?.[column] ?? "");
          if (left === right) return 0;
          return (left < right ? -1 : 1) * (ascending ? 1 : -1);
        });
      }
      if (typeof query.limit === "number") rows = rows.slice(0, query.limit);
      return { data: rows, error: null, count: rows.length };
    }

    const api = {
      select() { return api; },
      insert(payload) { query.mode = "insert"; query.payload = payload; return api; },
      update(payload) { query.mode = "update"; query.payload = payload; return api; },
      eq(column, value) { query.filters.push([column, value]); return api; },
      in() { return api; },
      order(column, options) { query.orders.push({ column, ascending: options?.ascending !== false }); return api; },
      limit(value) { query.limit = value; return api; },
      maybeSingle() {
        const result = execute();
        return Promise.resolve({ data: (result.data || [])[0] ?? null, error: null });
      },
      single() {
        const result = execute();
        return Promise.resolve({ data: (result.data || [])[0] ?? null, error: null });
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve(execute()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  function rpc(name, params) {
    if (name !== "medbiohim_save_card_pack") {
      return Promise.resolve({ data: null, error: { message: "unknown rpc" } });
    }
    const packs = (tables.card_packs ||= []);
    const items = (tables.card_pack_items ||= []);
    const versions = (tables.content_versions ||= []);
    const key = params.p_idempotency_key || null;
    if (key) {
      const existing = packs.find((row) => row.owner_id === params.p_owner_id && row.idempotency_key === key);
      if (existing) {
        return Promise.resolve({
          data: { pack: existing, card_count: items.filter((it) => it.pack_id === existing.id).length, idempotent: true },
          error: null,
        });
      }
    }
    const pack = {
      id: newId(),
      owner_id: params.p_owner_id,
      title: params.p_title,
      description: params.p_description || "",
      subject_slug: params.p_subject_slug ?? null,
      subject_id: params.p_subject_id ?? null,
      source: params.p_source || "user",
      is_published: Boolean(params.p_is_published),
      published_at: params.p_is_published ? new Date().toISOString() : null,
      idempotency_key: key,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    packs.push(pack);
    (params.p_items || []).forEach((it, index) => items.push({
      id: newId(),
      pack_id: pack.id,
      front: String(it.front || ""),
      back: String(it.back || ""),
      image_file_id: it.image_file_id || null,
      order_index: index,
      created_at: new Date().toISOString(),
    }));
    versions.push({
      id: newId(),
      table_name: "card_packs",
      row_key: { id: pack.id },
      version_no: 1,
      data: { title: pack.title, items: params.p_items || [] },
      source: params.p_version_source || "create",
      actor_user_id: params.p_owner_id,
      created_at: new Date().toISOString(),
    });
    return Promise.resolve({ data: { pack, card_count: (params.p_items || []).length, idempotent: false }, error: null });
  }
  return { from, rpc };
}

function setup(tables = {}) {
  const state = { user: USER, tables, db: null };
  state.db = makeDb(state.tables);
  globalThis.__MBH_SUBJECT__ = state;
  return state;
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    appPromise = (async () => {
      const [{ default: myLectures }, { default: myQuestions }, { default: ownQuiz }] = await Promise.all([
        import("../src/routes/my-lectures.ts"),
        import("../src/routes/my-questions.ts"),
        import("../src/routes/own-quiz.ts"),
      ]);
      const [{ registerListRoutes }, { registerCrudRoutes }, { registerImportRoutes }] = await Promise.all([
        import("../src/routes/card-packs/01-list.ts"),
        import("../src/routes/card-packs/02-crud.ts"),
        import("../src/routes/card-packs/03-import.ts"),
      ]);
      const cardPacks = new Hono();
      registerListRoutes(cardPacks);
      registerCrudRoutes(cardPacks);
      registerImportRoutes(cardPacks);

      const app = new Hono();
      app.route("/api/v1/my-lectures", myLectures);
      app.route("/api/v1/my-questions", myQuestions);
      app.route("/api/v1/own-quiz", ownQuiz);
      app.route("/api/v1/card-packs", cardPacks);
      return app;
    })();
  }
  return appPromise;
}

async function request(method, url, body, extraHeaders) {
  const app = await compose();
  const headers = { ...(extraHeaders || {}) };
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await app.request(url, {
    method,
    headers: Object.keys(headers).length ? headers : undefined,
    body: body === undefined ? undefined : JSON.stringify(body),
  }, {});
  return { status: response.status, body: await response.json() };
}

function userQuestionsStore(items) {
  return { site_content: [{ key: "user_questions", payload: { items }, updated_at: "2026-12-21T00:00:00.000Z" }] };
}
function lecturesStore(items) {
  return { site_content: [{ key: "lectures", payload: { items }, updated_at: "2026-12-21T00:00:00.000Z" }] };
}

// ── my-questions ───────────────────────────────────────────────────────────
test("my-questions: список фильтруется по ?subject_id= и не отдаёт чужие вопросы", async () => {
  setup(userQuestionsStore([
    { id: "uq-1", author_id: USER.id, subject_id: SUBJ_A, text: "Свой с предметом A" },
    { id: "uq-2", author_id: USER.id, subject_id: SUBJ_B, text: "Свой с предметом B" },
    { id: "uq-3", author_id: USER.id, text: "Свой без предмета" },
    { id: "uq-4", author_id: OTHER, subject_id: SUBJ_A, text: "Чужой с предметом A" },
  ]));

  const filtered = await request("GET", `/api/v1/my-questions?subject_id=${SUBJ_A}`);
  assert.equal(filtered.status, 200);
  assert.deepEqual(filtered.body.data.items.map((item) => item.id), ["uq-1"]);

  const all = await request("GET", "/api/v1/my-questions");
  assert.equal(all.status, 200);
  assert.deepEqual(all.body.data.items.map((item) => item.id).sort(), ["uq-1", "uq-2", "uq-3"]);

  const invalid = await request("GET", "/api/v1/my-questions?subject_id=not-a-uuid");
  assert.equal(invalid.status, 422);
  assert.equal(invalid.body.error.code, "VALIDATION_ERROR");
  assert.match(invalid.body.error.message, /subject_id/);
});

test("my-questions: subject_id сохраняется при создании, мусор — 422", async () => {
  const state = setup(userQuestionsStore([]));

  const created = await request("POST", "/api/v1/my-questions", {
    text: "Какой органоид отвечает за дыхание?",
    kind: "open",
    subject_id: SUBJ_A,
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.question.subject_id, SUBJ_A);
  const saved = state.tables.site_content[0].payload.items;
  assert.equal(saved.length, 1);
  assert.equal(saved[0].subject_id, SUBJ_A);

  const noSubject = await request("POST", "/api/v1/my-questions", {
    text: "Вопрос без предмета?",
    kind: "open",
  });
  assert.equal(noSubject.status, 201);
  assert.equal(noSubject.body.data.question.subject_id, null);

  const invalid = await request("POST", "/api/v1/my-questions", {
    text: "Вопрос с мусором?",
    kind: "open",
    subject_id: "histology",
  });
  assert.equal(invalid.status, 422);
  assert.equal(invalid.body.error.code, "VALIDATION_ERROR");
  assert.equal(state.tables.site_content[0].payload.items.length, 2, "мусорный subject_id не записан");
});

test("my-questions: правка subject_id принимается, служебные поля не перезаписываются", async () => {
  const state = setup(userQuestionsStore([
    { id: "uq-1", author_id: USER.id, subject_id: null, text: "Старый вопрос?", kind: "open", created_at: "2026-12-01T00:00:00.000Z" },
  ]));

  const patched = await request("PATCH", "/api/v1/my-questions/uq-1", { subject_id: SUBJ_B });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.data.question.subject_id, SUBJ_B);
  assert.equal(state.tables.site_content[0].payload.items[0].subject_id, SUBJ_B);

  const invalid = await request("PATCH", "/api/v1/my-questions/uq-1", { subject_id: "bad" });
  assert.equal(invalid.status, 422);
  assert.equal(state.tables.site_content[0].payload.items[0].subject_id, SUBJ_B, "невалидная правка не применена");

  const hijack = await request("PATCH", "/api/v1/my-questions/uq-1", { author_id: OTHER, created_at: "1970-01-01T00:00:00.000Z", text: "Новый текст вопроса?" });
  assert.equal(hijack.status, 200);
  const row = state.tables.site_content[0].payload.items[0];
  assert.equal(row.author_id, USER.id, "author_id не перезаписывается");
  assert.equal(row.created_at, "2026-12-01T00:00:00.000Z", "created_at не перезаписывается");
  assert.equal(row.subject_id, SUBJ_B, "subject_id сохраняется при правке других полей");
});

// ── my-lectures ────────────────────────────────────────────────────────────
test("my-lectures: список фильтруется по ?subject_id=, мусор — 422", async () => {
  setup(lecturesStore([
    { id: "lec-1", created_by: USER.id, subject_id: SUBJ_A, title: "Лекция A", updated_at: "2026-12-02T00:00:00.000Z" },
    { id: "lec-2", created_by: USER.id, title: "Лекция без предмета", updated_at: "2026-12-01T00:00:00.000Z" },
    { id: "lec-3", created_by: OTHER, subject_id: SUBJ_A, title: "Чужая лекция", updated_at: "2026-12-01T00:00:00.000Z" },
  ]));

  const filtered = await request("GET", `/api/v1/my-lectures?subject_id=${SUBJ_A}`);
  assert.equal(filtered.status, 200);
  assert.deepEqual(filtered.body.data.items.map((item) => item.id), ["lec-1"]);

  const invalid = await request("GET", "/api/v1/my-lectures?subject_id=oops");
  assert.equal(invalid.status, 422);
  assert.equal(invalid.body.error.code, "VALIDATION_ERROR");
});

test("my-lectures: subject_id сохраняется при создании, мусор — 422", async () => {
  const state = setup(lecturesStore([]));

  const created = await request("POST", "/api/v1/my-lectures", {
    title: "Моя лекция о крови",
    subject_slug: "histology",
    subject_id: SUBJ_B,
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.lecture.subject_id, SUBJ_B);
  const saved = state.tables.site_content[0].payload.items;
  assert.equal(saved[0].subject_id, SUBJ_B);

  const invalid = await request("POST", "/api/v1/my-lectures", {
    title: "Лекция с мусором",
    subject_slug: "histology",
    subject_id: "123",
  });
  assert.equal(invalid.status, 422);
  assert.equal(invalid.body.error.code, "VALIDATION_ERROR");
  assert.equal(state.tables.site_content[0].payload.items.length, 1, "мусорный subject_id не записан");
});

// ── card-packs ─────────────────────────────────────────────────────────────
function packRow(overrides) {
  return {
    id: newId(),
    owner_id: USER.id,
    title: "Пак",
    description: "",
    subject_slug: "histology",
    subject_id: null,
    source: "user",
    is_published: false,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    users: null,
    card_pack_items: [{ count: 2 }],
    ...overrides,
  };
}

test("card-packs: список фильтруется по ?subject_id= и отдаёт subject_id", async () => {
  const packA = packRow({ id: "11111111-aaaa-4aaa-8aaa-111111111111", title: "Пак A", subject_id: SUBJ_A });
  const packB = packRow({ id: "22222222-bbbb-4bbb-8bbb-222222222222", title: "Пак B" });
  setup({ card_packs: [packA, packB] });

  const filtered = await request("GET", `/api/v1/card-packs?subject_id=${SUBJ_A}`);
  assert.equal(filtered.status, 200);
  assert.deepEqual(filtered.body.data.items.map((item) => item.id), [packA.id]);
  assert.equal(filtered.body.data.items[0].subject_id, SUBJ_A);

  const all = await request("GET", "/api/v1/card-packs");
  assert.equal(all.status, 200);
  assert.equal(all.body.data.items.length, 2);
  assert.equal(all.body.data.items.find((item) => item.id === packB.id).subject_id, null);

  const invalid = await request("GET", "/api/v1/card-packs?subject_id=histology");
  assert.equal(invalid.status, 422);
  assert.equal(invalid.body.error.code, "VALIDATION_ERROR");
});

test("card-packs: subject_id сохраняется при создании и правке, мусор — 422", async () => {
  const state = setup({ card_packs: [], card_pack_items: [] });

  const created = await request("POST", "/api/v1/card-packs", {
    title: "Пак по гистологии",
    subject_id: SUBJ_B,
    items: [{ front: "Вопрос", back: "Ответ" }],
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.pack.subject_id, SUBJ_B);
  assert.equal(state.tables.card_packs.length, 1);
  assert.equal(state.tables.card_packs[0].subject_id, SUBJ_B);

  const invalidCreate = await request("POST", "/api/v1/card-packs", {
    title: "Пак с мусором",
    subject_id: "nope",
    items: [{ front: "Вопрос", back: "Ответ" }],
  });
  assert.equal(invalidCreate.status, 422);
  assert.equal(state.tables.card_packs.length, 1, "мусорный subject_id не создал пак");

  const packId = state.tables.card_packs[0].id;
  const patched = await request("PATCH", `/api/v1/card-packs/${packId}`, { subject_id: SUBJ_A });
  assert.equal(patched.status, 200);
  assert.equal(state.tables.card_packs[0].subject_id, SUBJ_A);

  const cleared = await request("PATCH", `/api/v1/card-packs/${packId}`, { subject_id: null });
  assert.equal(cleared.status, 200);
  assert.equal(state.tables.card_packs[0].subject_id, null);

  const invalidPatch = await request("PATCH", `/api/v1/card-packs/${packId}`, { subject_id: "bad" });
  assert.equal(invalidPatch.status, 422);
});

test("DATA-003: card-packs создание атомарное (RPC) и идемпотентное по Idempotency-Key", async () => {
  const state = setup({ card_packs: [], card_pack_items: [], content_versions: [] });
  const body = { title: "Пак идемпотентный", items: [{ front: "Фронт", back: "Бэк" }] };
  const first = await request("POST", "/api/v1/card-packs", body, { "idempotency-key": "idem-card-1" });
  assert.equal(first.status, 201);
  assert.equal(state.tables.card_packs.length, 1);
  assert.equal(state.tables.card_pack_items.length, 1);
  assert.equal(state.tables.card_packs[0].idempotency_key, "idem-card-1");
  assert.equal(state.tables.content_versions.length, 1, "версия 1 создана в том же RPC");
  const second = await request("POST", "/api/v1/card-packs", body, { "idempotency-key": "idem-card-1" });
  assert.equal(second.status, 201);
  assert.equal(second.body.data.pack.id, first.body.data.pack.id, "повтор вернул тот же пак");
  assert.equal(state.tables.card_packs.length, 1, "дубль пака не создан");
  assert.equal(state.tables.card_pack_items.length, 1, "дубль карточек не создан");
});

// ── own-quiz ───────────────────────────────────────────────────────────────
const NOTES_TEXT = Array.from({ length: 20 }, (_, index) => `Строка конспекта номер ${index + 1}: митохондрия — органоид, отвечающий за дыхание клетки.`).join("\n");

test("own-quiz: subject_id сохраняется при создании теста, мусор — 422", async () => {
  const state = setup({ own_quizzes: [] });

  const created = await request("POST", "/api/v1/own-quiz", {
    text: NOTES_TEXT,
    title: "Конспект по клетке",
    subject_id: SUBJ_A,
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.quiz.subject_id, SUBJ_A);
  assert.equal(state.tables.own_quizzes.length, 1);
  assert.equal(state.tables.own_quizzes[0].subject_id, SUBJ_A);

  const invalid = await request("POST", "/api/v1/own-quiz", {
    text: NOTES_TEXT,
    title: "Конспект с мусором",
    subject_id: "123",
  });
  assert.equal(invalid.status, 422);
  assert.equal(invalid.body.error.code, "VALIDATION_ERROR");
  assert.equal(state.tables.own_quizzes.length, 1, "мусорный subject_id не создал тест");
});

test("own-quiz: список фильтруется по ?subject_id=, мусор — 422", async () => {
  setup({
    own_quizzes: [
      { id: "q-1", user_id: USER.id, title: "Тест A", subject_id: SUBJ_A, questions: [], created_at: "2026-12-02T00:00:00.000Z" },
      { id: "q-2", user_id: USER.id, title: "Тест без предмета", subject_id: null, questions: [], created_at: "2026-12-01T00:00:00.000Z" },
    ],
  });

  const filtered = await request("GET", `/api/v1/own-quiz?subject_id=${SUBJ_A}`);
  assert.equal(filtered.status, 200);
  assert.deepEqual(filtered.body.data.items.map((item) => item.id), ["q-1"]);
  assert.equal(filtered.body.data.items[0].subject_id, SUBJ_A);

  const all = await request("GET", "/api/v1/own-quiz");
  assert.equal(all.status, 200);
  assert.equal(all.body.data.items.length, 2);

  const invalid = await request("GET", "/api/v1/own-quiz?subject_id=bad");
  assert.equal(invalid.status, 422);
  assert.equal(invalid.body.error.code, "VALIDATION_ERROR");
});
