/**
 * У-797: «Спросить ИИ» по вопросу — не больше трёх обращений на пару
 * (пользователь, вопрос).
 *
 * Поднимается настоящий Hono-роутер `src/routes/ai/explain.ts`. Подменены только
 * края: `requireAuth` (фиктивный студент), `lib/supabase` (фейковая база),
 * `routes/ai/helpers` (вместо провайдеров — счётчик), `lib/agent-passport`
 * (паспорта нет), `lib/medical-safety` и `lib/redis` (без сети). Журнал
 * `ai_call_log` — настоящий `logAiCall`: именно по нему маршрут считает попытки,
 * поэтому проверяется поведение, а не текст исходника.
 *
 * Run: node --test test/ai-question-limit.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";

import { Hono } from "hono";

// explain-cache.ts тянется динамически ПОСЛЕ registerHooks: он импортирует
// `./medical-safety` без расширения, а статический импорт исполняется до
// регистрации хуков и падает в ERR_MODULE_NOT_FOUND.
/** Кэш-ключ вопроса: модуль тянется один раз, после регистрации хуков. */
let cachedExplainCacheKey = null;
async function explainCacheKey(questionId, prompt) {
  if (!cachedExplainCacheKey) {
    const mod = await import("../src/lib/explain-cache.ts");
    cachedExplainCacheKey = mod.explainCacheKey;
  }
  return cachedExplainCacheKey(questionId, prompt);
}

const USER = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "student@example.test",
};
const OTHER_USER = "22222222-2222-4222-8222-222222222222";
const QUESTION_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_QUESTION_ID = "44444444-4444-4444-8444-444444444444";

const PROMPT = "Вопрос: что изображено на препарате? Мой ответ: митохондрия. Эталон: пластинчатое тельце.";
const EXPLAIN_TEXT = "**Что требует вопрос** — узнать структуру. **Почему эталон** — пластинчатые тельца.";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_QAI__;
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
export function createServiceClient() { return globalThis.__MBH_QAI__.db; }
export function createUserClient() { return globalThis.__MBH_QAI__.db; }
export function isConfigured() { return true; }
export async function verifyBearerUser() { return null; }
`;

/**
 * Заглушка генерации. Настоящий `trackedGeneration` пишет строку журнала через
 * `withAiCall`; заглушка делает то же самое руками — иначе счётчик обращений
 * проверялся бы на пустом журнале и тест ничего бы не доказывал.
 */
const HELPERS_STUB = `
export async function trackedGeneration(env, messages, requested, temperature, usage) {
  const state = globalThis.__MBH_QAI__;
  state.generations += 1;
  state.prompts.push(messages);
  if (state.aiError) throw state.aiError;
  await state.db.from("ai_call_log").insert({
    route: usage?.route,
    feature: usage?.feature,
    outcome: "ok",
    user_id: usage?.userId ?? null,
    provider: "stub",
    model: "stub-model",
    request_id: usage?.requestId ?? null,
    metadata: usage?.metadata ?? {},
  });
  return { text: state.aiText, provider: "stub", model: "stub-model" };
}
`;

const PASSPORT_STUB = `
export async function resolveActionDecision() {
  return { allowed: false, reason: "no_passport" };
}
`;

const SAFETY_STUB = `
export function withSafetyNote(text) {
  return { text: String(text ?? ""), result: { flagged: false, issues: [] } };
}
`;

const REDIS_STUB = `
export function getRedis() { return null; }
export async function rateLimit() { return { allowed: true, remaining: 99 }; }
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* foll through to the real resolver */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/middleware/auth.ts")) return { format: "module", source: AUTH_STUB, shortCircuit: true };
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    if (url.endsWith("/routes/ai/helpers.ts")) return { format: "module", source: HELPERS_STUB, shortCircuit: true };
    if (url.endsWith("/lib/agent-passport.ts")) return { format: "module", source: PASSPORT_STUB, shortCircuit: true };
    // medical-safety.ts не подменяем, но и не оставляем узлу без подсказки:
    // explain-cache.ts импортирует его БЕЗ расширения, а узел с хуками резолвит
    // только по явному правилу выше. Отдаём настоящий файл как module-typescript.
    if (url.endsWith("/lib/medical-safety.ts")) {
      const source = readFileSync(new URL("../src/lib/medical-safety.ts", import.meta.url), "utf8");
      return { format: "module-typescript", source, shortCircuit: true };
    }
    if (url.endsWith("/lib/redis.ts")) return { format: "module", source: REDIS_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

/** Мини-клиент Supabase: фильтры eq/in, count(head), insert, upsert, maybeSingle. */
function makeDb(tables, { countError = null } = {}) {
  // PostgREST-путь `metadata->>question_id` — ключ jsonb, а не колонка.
  const readValue = (row, column) => {
    if (column.includes("->>")) {
      const [path, key] = column.split("->>");
      const base = row?.[path];
      return base && typeof base === "object" ? base[key] : undefined;
    }
    return row?.[column];
  };

  function from(table) {
    const query = { table, filters: [], limit: null, insertRows: null, upsertRow: null, upsertOpts: null, head: false };
    const list = () => (tables[table] ||= []);

    function matched() {
      let rows = list().slice();
      for (const [op, column, value] of query.filters) {
        if (op === "eq") rows = rows.filter((row) => String(readValue(row, column)) === String(value));
        else if (op === "in") rows = rows.filter((row) => value.map(String).includes(String(readValue(row, column))));
      }
      return typeof query.limit === "number" ? rows.slice(0, query.limit) : rows;
    }

    function execute() {
      if (query.insertRows) {
        for (const row of query.insertRows) list().push({ ...row });
        return { data: null, error: null, count: null };
      }
      if (query.upsertRow) {
        const keyColumn = query.upsertOpts?.onConflict || "key";
        const index = list().findIndex((row) => String(row[keyColumn]) === String(query.upsertRow[keyColumn]));
        if (index >= 0) list()[index] = { ...list()[index], ...query.upsertRow };
        else list().push({ ...query.upsertRow });
        return { data: null, error: null, count: null };
      }
      if (query.head) {
        if (countError) return { data: null, error: countError, count: null };
        return { data: null, error: null, count: matched().length };
      }
      const rows = matched();
      return { data: rows, error: null, count: rows.length };
    }

    const api = {
      select(_columns, options) { if (options?.head) query.head = true; return api; },
      insert(row) { query.insertRows = Array.isArray(row) ? row : [row]; return api; },
      upsert(row, options) { query.upsertRow = row; query.upsertOpts = options; return api; },
      eq(column, value) { query.filters.push(["eq", column, value]); return api; },
      in(column, values) { query.filters.push(["in", column, values]); return api; },
      limit(value) { query.limit = value; return api; },
      order() { return api; },
      maybeSingle() { const result = execute(); return Promise.resolve({ data: (result.data || [])[0] ?? null, error: result.error }); },
      single() { const result = execute(); return Promise.resolve({ data: (result.data || [])[0] ?? null, error: result.error }); },
      then(onFulfilled, onRejected) { return Promise.resolve(execute()).then(onFulfilled, onRejected); },
    };
    return api;
  }

  return { from };
}

/** Строка журнала: по умолчанию — успешное обращение этого студента к этому вопросу. */
function logRow(overrides = {}) {
  return {
    route: "POST /ai/explain",
    feature: "explain",
    outcome: "ok",
    user_id: USER.id,
    metadata: { question_id: QUESTION_ID },
    ...overrides,
  };
}

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: explain } = await import("../src/routes/ai/explain.ts");
    const app = new Hono();
    app.route("/api/v1/ai", explain);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

/** Свежее состояние на каждый тест: журнал, кэш, счётчик генераций. */
function setup({ log = [], cached = null, countError = null, ...rest } = {}) {
  const state = {
    user: USER,
    tables: {
      ai_call_log: [...log],
      site_content: cached ? [cached] : [],
      agent_runs: [],
    },
    generations: 0,
    prompts: [],
    aiText: EXPLAIN_TEXT,
    ...rest,
  };
  state.db = makeDb(state.tables, { countError });
  globalThis.__MBH_QAI__ = state;
  return state;
}

async function post(payload = {}) {
  const app = await compose();
  const response = await app.request("/api/v1/ai/explain", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      question_id: QUESTION_ID,
      prompt: PROMPT,
      subject_name: "Гистология, цитология",
      ...payload,
    }),
  }, {});
  return { status: response.status, body: await response.json() };
}

test("первое обращение: 200 и остаток попыток в ответе", async () => {
  const state = setup();
  const { status, body } = await post();

  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.data.limit, 3);
  assert.equal(body.data.used, 1);
  assert.equal(body.data.remaining, 2);
  assert.equal(state.generations, 1, "первое обращение идёт в модель");
  assert.equal(state.tables.ai_call_log.length, 1, "обращение записано в журнал");
});

test("лимит 3: три обращения проходят, четвёртое — 429 AI_QUESTION_LIMIT", async () => {
  const state = setup();

  for (const expected of [1, 2, 3]) {
    const { status, body } = await post();
    assert.equal(status, 200, `обращение ${expected} должно проходить`);
    assert.equal(body.data.used, expected);
    assert.equal(body.data.remaining, 3 - expected);
  }

  // Модель зовёт только первое обращение: второй и третий клики берут текст
  // из общего кэша (У-772) — это тоже обращения, но не генерации.
  const generationsBeforeBlocked = state.generations;
  const blocked = await post();
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.ok, false);
  assert.equal(blocked.body.error.code, "AI_QUESTION_LIMIT");
  assert.deepEqual(blocked.body.error.details, { limit: 3, used: 3, remaining: 0 });
  assert.match(blocked.body.error.message, /3 из 3/, "в сообщении видно, сколько исчерпано");
  assert.match(blocked.body.error.message, /[А-Яа-яЁё]/, "сообщение для человека — по-русски");
  assert.equal(state.generations, generationsBeforeBlocked, "заблокированный вызов модель не зовёт");
});

test("заблокированное обращение не съедает попытки: после отказа остаток не растёт", async () => {
  setup({ log: [logRow(), logRow(), logRow()] });
  const blocked = await post();
  assert.equal(blocked.status, 429);
  const again = await post();
  assert.equal(again.status, 429);
  assert.equal(again.body.error.details.used, 3);
});

test("попадание в общий кэш — тоже обращение: лимит не обходится повторным кликом", async () => {
  const cached = {
    key: await explainCacheKey(QUESTION_ID, PROMPT),
    payload: { text: "Готовый разбор из общего кэша.", question_id: QUESTION_ID, kind: "explain" },
    updated_at: new Date().toISOString(),
  };
  const state = setup({ cached });

  for (const expected of [1, 2, 3]) {
    const { status, body } = await post();
    assert.equal(status, 200);
    assert.equal(body.data.cached, true, "текст берётся из кэша");
    assert.equal(body.data.used, expected);
  }
  assert.equal(state.generations, 0, "модель не звали — только кэш");

  const blocked = await post();
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, "AI_QUESTION_LIMIT");
});

test("чужие обращения и другие вопросы лимит не тратят", async () => {
  setup({
    log: [
      logRow({ user_id: OTHER_USER }),
      logRow({ user_id: OTHER_USER }),
      logRow({ user_id: OTHER_USER }),
      logRow({ metadata: { question_id: OTHER_QUESTION_ID } }),
      logRow({ metadata: { question_id: OTHER_QUESTION_ID } }),
      logRow({ metadata: { question_id: OTHER_QUESTION_ID } }),
    ],
  });
  const { status, body } = await post();
  assert.equal(status, 200);
  assert.equal(body.data.used, 1, "считается только пара «этот студент + этот вопрос»");
});

test("неудачные обращения лимит не тратят: отказ провайдера — не попытка студента", async () => {
  setup({ log: [logRow({ outcome: "error" }), logRow({ outcome: "error" }), logRow({ outcome: "error" })] });
  const { status, body } = await post();
  assert.equal(status, 200);
  assert.equal(body.data.used, 1);
});

test("отклонения по суточной квоте не считаются обращениями по вопросу", async () => {
  setup({ log: [logRow({ outcome: "rate_limited" }), logRow({ outcome: "rate_limited" }), logRow({ outcome: "rate_limited" })] });
  const { status } = await post();
  assert.equal(status, 200);
});

test("журнал недоступен — разбор не блокируем (fail-open)", async () => {
  const state = setup({ countError: { message: "journal unavailable" } });
  const { status, body } = await post();
  assert.equal(status, 200, "телеметрия не имеет права отнимать разбор");
  assert.equal(body.data.used, 1);
  assert.equal(state.generations, 1);
});
