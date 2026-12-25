/**
 * Полный разбор вопроса: кэш в site_content и границы доступа.
 *
 * Поднимается настоящий Hono-роутер `src/routes/ai/breakdown.ts`. Подменены
 * только три края: `requireAuth` (фиктивный пользователь), `lib/supabase`
 * (фейковый клиент вместо сети) и `routes/ai/breakdown-ai` (вместо провайдеров
 * считаем вызовы модели). Поэтому проверяется поведение, а не текст исходника:
 * второй POST не зовёт модель, незавершённая попытка не получает эталон.
 *
 * Run: node --test test/ai-breakdown.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";
import {
  BREAKDOWN_SCHEMA_VERSION,
  breakdownKey,
  buildBreakdownPrompt,
  normalizeBreakdownRecord,
  snapshotHasQuestion,
} from "../src/lib/question-breakdown.ts";

const USER = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "student@example.test",
};
const QUESTION_ID = "22222222-2222-4222-8222-222222222222";
const SUBJECT_ID = "33333333-3333-4333-8333-333333333333";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_BREAKDOWN__;
  if (!state.user) {
    return c.json({ ok: false, error: { code: "UNAUTHORIZED", message: "Требуется авторизация" }, requestId: "test" }, 401);
  }
  c.set("user", state.user);
  c.set("accessToken", "fake-access-token");
  c.set("supabase", state.db);
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_BREAKDOWN__.db; }
export function createUserClient() { return globalThis.__MBH_BREAKDOWN__.db; }
export function isConfigured() { return true; }
export async function verifyBearerUser() { return null; }
`;

/**
 * Заглушка генерации: считает вызовы и запоминает промпты. Ровно это и нужно
 * доказать — «второй POST без force модель не зовёт».
 */
const AI_STUB = `
export async function generateBreakdown(env, messages) {
  const state = globalThis.__MBH_BREAKDOWN__;
  state.generations += 1;
  state.prompts.push(messages);
  if (state.aiError) throw state.aiError;
  return { text: state.aiText, provider: "stub", model: state.aiModel };
}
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
    if (url.endsWith("/middleware/auth.ts")) return { format: "module", source: AUTH_STUB, shortCircuit: true };
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    if (url.endsWith("/routes/ai/breakdown-ai.ts")) return { format: "module", source: AI_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/** Мини-клиент Supabase: фильтры eq/neq/in, limit, maybeSingle и upsert. */
function makeDb(tables) {
  function from(table) {
    const query = { table, filters: [], limit: null, upsertRow: null, upsertOpts: null };

    function matched() {
      let rows = (tables[table] || []).slice();
      for (const [op, column, value] of query.filters) {
        if (op === "eq") rows = rows.filter((row) => String(row[column]) === String(value));
        else if (op === "neq") rows = rows.filter((row) => String(row[column]) !== String(value));
        else if (op === "in") rows = rows.filter((row) => value.map(String).includes(String(row[column])));
      }
      return typeof query.limit === "number" ? rows.slice(0, query.limit) : rows;
    }

    function execute() {
      if (query.upsertRow) {
        const list = tables[table] || (tables[table] = []);
        const keyColumn = query.upsertOpts?.onConflict || "key";
        const index = list.findIndex((row) => String(row[keyColumn]) === String(query.upsertRow[keyColumn]));
        if (index >= 0) list[index] = { ...list[index], ...query.upsertRow };
        else list.push({ ...query.upsertRow });
        return { data: null, error: null };
      }
      const rows = matched();
      return { data: rows, error: null, count: rows.length };
    }

    const api = {
      select() { return api; },
      eq(column, value) { query.filters.push(["eq", column, value]); return api; },
      neq(column, value) { query.filters.push(["neq", column, value]); return api; },
      in(column, values) { query.filters.push(["in", column, values]); return api; },
      limit(value) { query.limit = value; return api; },
      order() { return api; },
      maybeSingle() { const result = execute(); return Promise.resolve({ data: result.data[0] ?? null, error: null }); },
      single() { const result = execute(); return Promise.resolve({ data: result.data[0] ?? null, error: null }); },
      upsert(row, options) { query.upsertRow = row; query.upsertOpts = options; return api; },
      then(onFulfilled, onRejected) { return Promise.resolve(execute()).then(onFulfilled, onRejected); },
    };
    return api;
  }
  return { from };
}

function questionRow(overrides = {}) {
  return {
    id: QUESTION_ID,
    subject_id: SUBJECT_ID,
    topic_id: null,
    type: "mcq",
    text: "Какой механизм повышает артериальное давление при стенозе почечной артерии?",
    answer: "2",
    options: [
      { label: "Снижение секреции ренина", correct: false },
      { label: "Активация ренин-ангиотензиновой системы", correct: true },
      { label: "Рост почечного кровотока", correct: false },
    ],
    explanation: "Стеноз → гипоперфузия → ренин → ангиотензин II → вазоконстрикция.",
    is_published: true,
    archived_at: null,
    subjects: { name: "Физиология", slug: "physiology" },
    topic: { title: "Почечная регуляция" },
    ...overrides,
  };
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: breakdown } = await import("../src/routes/ai/breakdown.ts");
    const app = new Hono();
    app.route("/api/v1/ai", breakdown);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

/** Свежее состояние на каждый тест: таблицы, счётчик вызовов модели, промпты. */
function setup({ user = USER, tables = {}, ...rest } = {}) {
  const state = {
    user,
    tables: {
      site_content: [],
      questions: [questionRow()],
      subjects: [{ id: SUBJECT_ID, specialty_slug: null }],
      test_attempts: [],
      test_answers: [],
      test_preparation_sessions: [],
      test_preparation_results: [],
      ...tables,
    },
    generations: 0,
    prompts: [],
    aiText: "**Что требует вопрос** — найти механизм. **Почему ответ из ключа** — РААС.",
    aiModel: "stub-model-1",
    ...rest,
  };
  state.db = makeDb(state.tables);
  globalThis.__MBH_BREAKDOWN__ = state;
  return state;
}

function get(app, query = `?question_id=${QUESTION_ID}`) {
  return app.request(`/api/v1/ai/breakdown${query}`, { method: "GET" }, {});
}

function post(app, body) {
  return app.request("/api/v1/ai/breakdown", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }, {});
}

test("GET без сохранённого разбора отвечает 404", async () => {
  setup();
  const app = await compose();
  const response = await get(app);
  assert.equal(response.status, 404);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "NOT_FOUND");
});

test("POST генерирует разбор и кладёт его в site_content", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(app, { question_id: QUESTION_ID });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.cached, false);
  assert.equal(body.data.stored, true);
  assert.equal(body.data.question_id, QUESTION_ID);
  assert.equal(body.data.subject_slug, "physiology");
  assert.equal(body.data.model, "stub-model-1");
  assert.equal(body.data.schema_version, BREAKDOWN_SCHEMA_VERSION);
  assert.ok(body.data.generated_at);
  assert.match(body.data.markdown, /Почему ответ из ключа/);
  assert.equal(state.generations, 1);

  const rows = state.tables.site_content;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].key, `breakdown:${QUESTION_ID}`);
  assert.deepEqual(
    Object.keys(rows[0].payload).sort(),
    ["generated_at", "markdown", "model", "question_id", "schema_version", "subject_slug"],
    "payload хранит ровно контрактные поля",
  );
  assert.equal(rows[0].payload.schema_version, BREAKDOWN_SCHEMA_VERSION);
  assert.ok(rows[0].updated_at, "updated_at пишется вместе с payload");
});

test("повторный POST без force отдаёт кэш и не зовёт модель", async () => {
  const state = setup();
  const app = await compose();

  const first = await (await post(app, { question_id: QUESTION_ID })).json();
  const second = await post(app, { question_id: QUESTION_ID });
  assert.equal(second.status, 200);
  const cached = await second.json();

  assert.equal(cached.data.cached, true);
  assert.equal(cached.data.markdown, first.data.markdown);
  assert.equal(state.generations, 1, "модель вызывается один раз на вопрос");
  assert.equal(state.tables.site_content.length, 1, "вторая строка не создаётся");
});

test("force перегенерирует разбор и перезаписывает ту же строку", async () => {
  const state = setup();
  const app = await compose();
  await post(app, { question_id: QUESTION_ID });

  state.aiText = "**Что требует вопрос** — обновлённый разбор.";
  const forced = await post(app, { question_id: QUESTION_ID, force: true });
  const body = await forced.json();

  assert.equal(body.data.cached, false);
  assert.match(body.data.markdown, /обновлённый разбор/);
  assert.equal(state.generations, 2);
  assert.equal(state.tables.site_content.length, 1, "upsert по ключу, а не вторая строка");
  assert.equal(state.tables.site_content[0].payload.markdown, body.data.markdown);
});

test("GET отдаёт сохранённый разбор", async () => {
  const state = setup();
  const app = await compose();
  const generated = await (await post(app, { question_id: QUESTION_ID })).json();
  state.generations = 0;

  const response = await get(app);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.cached, true);
  assert.equal(body.data.markdown, generated.data.markdown);
  assert.equal(state.generations, 0);
});

test("без авторизации GET и POST отвечают 401 и модель не зовут", async () => {
  const state = setup({ user: null });
  const app = await compose();

  const unauthGet = await get(app);
  assert.equal(unauthGet.status, 401);

  const unauthPost = await post(app, { question_id: QUESTION_ID });
  assert.equal(unauthPost.status, 401);
  assert.equal(state.generations, 0);
  assert.equal(state.tables.site_content.length, 0);
});

test("незавершённая попытка не получает эталон: 403 и никакой генерации", async () => {
  const state = setup({
    tables: {
      test_attempts: [{
        id: "44444444-4444-4444-8444-444444444444",
        user_id: USER.id,
        status: "in_progress",
        question_snapshot: [{ id: QUESTION_ID, text: "Какой механизм…" }],
      }],
    },
  });
  const app = await compose();

  const response = await post(app, { question_id: QUESTION_ID });
  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.error.code, "ANSWER_NOT_REVEALED");
  assert.equal(state.generations, 0, "пока эталон закрыт, модель не тратится");
  assert.equal(state.tables.site_content.length, 0);

  const cachedGet = await get(app);
  assert.equal(cachedGet.status, 403);
});

test("завершённая попытка эталон не закрывает, а ответ в подготовке открывает разбор", async () => {
  const submitted = setup({
    tables: {
      test_attempts: [{
        id: "55555555-5555-4555-8555-555555555555",
        user_id: USER.id,
        status: "submitted",
        question_snapshot: [{ id: QUESTION_ID }],
      }],
    },
  });
  const app = await compose();
  assert.equal((await post(app, { question_id: QUESTION_ID })).status, 200);
  assert.equal(submitted.generations, 1);

  // Активная сессия подготовки, но вопрос уже отвечен: клиенту эталон показан,
  // значит и разбор отдаём (так же ведёт себя saveSupabasePreparation/reveal).
  const answered = setup({
    tables: {
      test_preparation_sessions: [{
        id: "66666666-6666-4666-8666-666666666666",
        user_id: USER.id,
        status: "in_progress",
        question_ids: [QUESTION_ID],
      }],
      test_preparation_results: [{
        session_id: "66666666-6666-4666-8666-666666666666",
        user_id: USER.id,
        question_id: QUESTION_ID,
      }],
    },
  });
  assert.equal((await post(app, { question_id: QUESTION_ID })).status, 200);
  assert.equal(answered.generations, 1);
});

test("ответ, сохранённый в активной попытке, разбор открывает", async () => {
  const ATTEMPT_ID = "88888888-8888-4888-8888-888888888888";
  const state = setup({
    tables: {
      test_attempts: [{
        id: ATTEMPT_ID,
        user_id: USER.id,
        status: "in_progress",
        question_snapshot: [{ id: QUESTION_ID }],
      }],
      // Студент уже проверил ответ: интерфейс в этот момент показывает разбор.
      test_answers: [{ attempt_id: ATTEMPT_ID, question_id: QUESTION_ID }],
    },
  });
  const app = await compose();
  const response = await post(app, { question_id: QUESTION_ID });
  assert.equal(response.status, 200);
  assert.equal(state.generations, 1);
});

test("активная сессия подготовки без ответа закрывает разбор", async () => {
  const state = setup({
    tables: {
      test_preparation_sessions: [{
        id: "77777777-7777-4777-8777-777777777777",
        user_id: USER.id,
        status: "in_progress",
        question_ids: [QUESTION_ID],
      }],
    },
  });
  const app = await compose();
  const response = await post(app, { question_id: QUESTION_ID });
  assert.equal(response.status, 403);
  assert.equal(state.generations, 0);
});

test("в промпт не уходят персональные данные и ответ студента", async () => {
  const state = setup();
  const app = await compose();
  // Лишние поля клиента сервер игнорирует: разбор общий для всех студентов.
  await post(app, { question_id: QUESTION_ID, chosen: "Я ВЫБРАЛ ЭТОТ ВАРИАНТ", answer_text: "мой ответ" });

  assert.equal(state.prompts.length, 1);
  const prompt = JSON.stringify(state.prompts[0]);
  assert.match(prompt, /Какой механизм повышает артериальное давление/);
  assert.match(prompt, /Ответ в ключе/);
  assert.ok(!prompt.includes(USER.id), "id пользователя в промпт не попадает");
  assert.ok(!prompt.includes(USER.email), "e-mail в промпт не попадает");
  assert.ok(!prompt.includes("Я ВЫБРАЛ ЭТОТ ВАРИАНТ"), "выбранный ответ не попадает");
  assert.ok(!prompt.includes("мой ответ"), "текст ответа не попадает");
});

test("валидация: битый question_id и JSON — 422 без вызова модели", async () => {
  const state = setup();
  const app = await compose();

  const badGet = await get(app, "?question_id=not-a-uuid");
  assert.equal(badGet.status, 422);

  const badPost = await post(app, { question_id: "not-a-uuid" });
  assert.equal(badPost.status, 422);
  assert.equal(state.generations, 0);

  const noBody = await app.request("/api/v1/ai/breakdown", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{",
  }, {});
  assert.equal(noBody.status, 422);
});

test("модуль разбора: ключ, схема и поиск вопроса в снимке", () => {
  assert.equal(breakdownKey(` ${QUESTION_ID.toUpperCase()} `), `breakdown:${QUESTION_ID}`);
  assert.equal(normalizeBreakdownRecord({ markdown: "  " }, QUESTION_ID), null);
  assert.equal(normalizeBreakdownRecord({ markdown: "ok", question_id: "other" }, QUESTION_ID), null);
  const record = normalizeBreakdownRecord({ markdown: "ok", question_id: QUESTION_ID }, QUESTION_ID);
  assert.equal(record.markdown, "ok");
  assert.equal(record.schema_version, 0);

  assert.equal(snapshotHasQuestion([{ id: QUESTION_ID }], QUESTION_ID), true);
  assert.equal(snapshotHasQuestion(JSON.stringify([QUESTION_ID]), QUESTION_ID), true);
  assert.equal(snapshotHasQuestion(null, QUESTION_ID), false);

  const prompt = buildBreakdownPrompt({
    question: "Вопрос",
    options: [{ key: "А", label: "Первый" }, { label: "Второй" }],
    reference: "Б) Второй",
    subjectName: "Физиология",
  });
  assert.match(prompt, /А\) Первый/);
  assert.match(prompt, /2\) Второй/);
  assert.match(prompt, /Ответ в ключе: Б\) Второй/);
  assert.ok(!prompt.includes("Мой ответ"), "общий разбор не знает выбора студента");
});

test("живой вопрос из кэша отдаётся на GET и на POST и модель не зовёт", async () => {
  const state = setup();
  const app = await compose();
  const generated = await (await post(app, { question_id: QUESTION_ID })).json();
  state.generations = 0;

  const cachedGet = await get(app);
  assert.equal(cachedGet.status, 200);
  const getBody = await cachedGet.json();
  assert.equal(getBody.data.cached, true);
  assert.equal(getBody.data.markdown, generated.data.markdown);

  const cachedPost = await post(app, { question_id: QUESTION_ID });
  assert.equal(cachedPost.status, 200);
  const postBody = await cachedPost.json();
  assert.equal(postBody.data.cached, true);
  assert.equal(postBody.data.markdown, generated.data.markdown);

  assert.equal(state.generations, 0, "живой вопрос из кэша не платит за генерацию");
  assert.equal(state.tables.site_content.length, 1);
});

test("архивный и черновой вопрос разбор не отдаёт: 404 на GET и на POST, даже если он в кэше", async () => {
  const state = setup();
  const app = await compose();
  const generated = await (await post(app, { question_id: QUESTION_ID })).json();
  state.generations = 0;
  assert.equal(state.tables.site_content.length, 1, "готовый разбор в кэше есть");

  // Вопрос ушёл в архив — разбор (эталон) по нему больше не отдаётся.
  state.tables.questions[0].archived_at = "2026-12-26T00:00:00.000Z";

  const archivedGet = await get(app);
  assert.equal(archivedGet.status, 404);
  const archivedGetBody = await archivedGet.json();
  assert.equal(archivedGetBody.error.code, "NOT_FOUND");
  assert.equal(JSON.stringify(archivedGetBody).includes(generated.data.markdown), false, "разбор архивного вопроса не ушёл в ответ GET");

  const archivedPost = await post(app, { question_id: QUESTION_ID });
  assert.equal(archivedPost.status, 404);
  const archivedPostBody = await archivedPost.json();
  assert.equal(archivedPostBody.error.code, "NOT_FOUND");
  assert.equal(JSON.stringify(archivedPostBody).includes(generated.data.markdown), false, "кэш-ветка POST не отдаёт разбор архивного вопроса");
  assert.equal(state.generations, 0, "по архивному вопросу модель не зовут даже с force");

  const archivedForced = await post(app, { question_id: QUESTION_ID, force: true });
  assert.equal(archivedForced.status, 404);
  assert.equal(state.generations, 0);

  // Черновой вопрос (is_published = false) — тот же 404.
  state.tables.questions[0].archived_at = null;
  state.tables.questions[0].is_published = false;
  assert.equal((await get(app)).status, 404);
  assert.equal((await post(app, { question_id: QUESTION_ID })).status, 404);
  assert.equal(state.generations, 0);
});
