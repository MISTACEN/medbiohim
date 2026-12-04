/**
 * POST /ai/oral-check — устная проверка ответа по эталону.
 *
 * Поднимается настоящий Hono-роутер `src/routes/ai/oral-check.ts`. Подменены
 * ровно края: `requireAuth` (фиктивный пользователь), `lib/supabase` (журнал
 * ИИ в памяти), `lib/redis` (квота и всплеск без сети) и биндинг Workers AI
 * (вместо модели — заданный JSON). Грейдер `aiGradeOpenAnswer` при этом
 * настоящий: проверяется разбор вердикта и `missing`, а не заглушка.
 *
 * Run: node --test test/oral-check.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";

import { Hono } from "hono";

const USER = {
  id: "22222222-2222-4222-8222-222222222222",
  email: "student@example.test",
};

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_ORAL__;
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
export function createServiceClient() { return globalThis.__MBH_ORAL__.db; }
export function createUserClient() { return globalThis.__MBH_ORAL__.db; }
export function isConfigured() { return true; }
export async function verifyBearerUser() { return null; }
`;

/**
 * Квота и всплеск без Redis. `quotaExhausted` имитирует 41-ю проверку за
 * сутки: именно ключ `ai:day:oral_exam:*` отказывает, всплеск остаётся живым.
 */
const REDIS_STUB = `
export function getRedis() { return null; }
export async function rateLimit(env, key, limit, seconds) {
  const state = globalThis.__MBH_ORAL__;
  state.rateCalls.push({ key, limit, seconds });
  if (state.quotaExhausted && key.startsWith("ai:day:oral_exam:")) {
    return { allowed: false, remaining: 0 };
  }
  if (state.burstExhausted && key.startsWith("ai:oral-check:")) {
    return { allowed: false, remaining: 0 };
  }
  return { allowed: true, remaining: limit };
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
    if (url.endsWith("/lib/redis.ts")) return { format: "module", source: REDIS_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});

test.after(() => {
  hooks.deregister();
});

let appPromise = null;
async function compose() {
  if (!appPromise) {
    const { default: oralCheck } = await import("../src/routes/ai/oral-check.ts");
    const app = new Hono();
    // Тот же путь, что в src/index.ts (v1.route("/ai", gatedModule("tutor", ai))).
    app.route("/api/v1/ai", oralCheck);
    appPromise = Promise.resolve(app);
  }
  return appPromise;
}

const GRADE = {
  partial: {
    verdict: "partial",
    score: 75,
    confidence: 0.8,
    missing: "термин «реверберация»; формула",
    reason: "главное названо, не хватает термина",
  },
};

/** Свежее состояние на каждый тест: журнал, счётчики, ответ модели. */
function setup({ user = USER, env, ...rest } = {}) {
  const state = {
    user,
    logs: [],
    rateCalls: [],
    aiCalls: [],
    quotaExhausted: false,
    burstExhausted: false,
    aiResponse: JSON.stringify(GRADE.partial),
    ...rest,
  };
  state.ai = {
    run: async (model, payload) => {
      state.aiCalls.push({ model, payload });
      return { response: state.aiResponse };
    },
  };
  state.env = env !== undefined ? env : { AI: state.ai };
  state.db = {
    from(table) {
      return {
        insert: async (row) => {
          state.logs.push({ table, row });
          return { error: null };
        },
      };
    },
  };
  globalThis.__MBH_ORAL__ = state;
  return state;
}

const QUESTION = "Что такое реверберация возбуждения?";
const REFERENCE = "Реверберация — циркуляция возбуждения по кольцу нейронов, которая поддерживает сигнал после прекращения стимула.";
const ANSWER = "Сигнал продолжает ходить по кругу нейронов, когда стимул уже убрали.";

const goodBody = () => ({
  question: QUESTION,
  reference: REFERENCE,
  answer: ANSWER,
  subject: "physiology",
  mode: "colloquium",
});

function post(app, body, env) {
  return app.request(
    "/api/v1/ai/oral-check",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    },
    env,
  );
}

test("маршрут смонтирован на /api/v1/ai/oral-check и закрыт requireAuth", async () => {
  const barrel = await readFile(new URL("../src/routes/ai.ts", import.meta.url), "utf8");
  assert.match(barrel, /import oralCheck from "\.\/ai\/oral-check"/);
  assert.match(barrel, /ai\.route\("\/", oralCheck\)/);

  const index = await readFile(new URL("../src/index.ts", import.meta.url), "utf8");
  assert.match(index, /v1\.route\("\/ai", gatedModule\("tutor", ai\)\)/);

  const route = await readFile(new URL("../src/routes/ai/oral-check.ts", import.meta.url), "utf8");
  assert.match(route, /ai\.post\("\/oral-check", requireAuth, async \(c\) => \{/);
});

test("без токена — 401 и модель не зовётся", async () => {
  const state = setup({ user: null });
  const app = await compose();

  const response = await post(app, goodBody(), state.env);
  assert.equal(response.status, 401);
  assert.equal(state.aiCalls.length, 0);
});

test("пустой вопрос и пустой ответ — 400 русским текстом, без вызова модели", async () => {
  const state = setup();
  const app = await compose();

  const noQuestion = await post(app, { ...goodBody(), question: "   " }, state.env);
  assert.equal(noQuestion.status, 400);
  const questionBody = await noQuestion.json();
  assert.equal(questionBody.error.code, "VALIDATION");
  assert.match(questionBody.error.message, /Пустой вопрос/);

  const noAnswer = await post(app, { ...goodBody(), answer: "" }, state.env);
  assert.equal(noAnswer.status, 400);
  const answerBody = await noAnswer.json();
  assert.equal(answerBody.error.code, "VALIDATION");
  assert.match(answerBody.error.message, /Пустой ответ/);

  const noReference = await post(app, { ...goodBody(), reference: " " }, state.env);
  assert.equal(noReference.status, 400);
  assert.match((await noReference.json()).error.message, /эталонный ответ/);

  assert.equal(state.aiCalls.length, 0);
  assert.equal(state.rateCalls.filter((call) => call.key.startsWith("ai:day:")).length, 0, "квота не тратится на пустышку");
});

test("слишком длинные вопрос/эталон/ответ — 400 и без модели", async () => {
  const state = setup();
  const app = await compose();

  const hugeQuestion = await post(app, { ...goodBody(), question: "а".repeat(7000) }, state.env);
  assert.equal(hugeQuestion.status, 400);
  assert.equal((await hugeQuestion.json()).error.code, "PAYLOAD_TOO_LARGE");

  const hugeReference = await post(app, { ...goodBody(), reference: "а".repeat(7000) }, state.env);
  assert.equal(hugeReference.status, 400);
  assert.match((await hugeReference.json()).error.message, /6 КБ/);

  const hugeAnswer = await post(app, { ...goodBody(), answer: "a".repeat(5000) }, state.env);
  assert.equal(hugeAnswer.status, 400);
  const hugeAnswerBody = await hugeAnswer.json();
  assert.equal(hugeAnswerBody.error.code, "PAYLOAD_TOO_LARGE");
  assert.match(hugeAnswerBody.error.message, /4 КБ/);

  assert.equal(state.aiCalls.length, 0);
});

test("200 с мок-грейдом: вердикт, score 0..1, missing разобран, устный режим и предмет", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(app, goodBody(), state.env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);

  const data = body.data;
  assert.equal(data.verdict, "partial");
  assert.equal(data.score, 0.75);
  assert.ok(data.score >= 0 && data.score <= 1);
  assert.deepEqual(data.missing, ["термин «реверберация»", "формула"]);
  assert.equal(data.reason, GRADE.partial.reason);
  assert.equal(data.debug.provider, "workers-ai");

  // Обратная связь — 2–4 русских предложения, а не сырой JSON модели.
  const sentences = data.feedback.split(/(?<=[.!?])\s+/).filter(Boolean);
  assert.ok(sentences.length >= 2 && sentences.length <= 4, `предложений: ${sentences.length}`);
  assert.match(data.feedback, /Не хватает/);

  // Грейдер получил устную роль и человеческое имя предмета.
  assert.equal(state.aiCalls.length, 1);
  const system = state.aiCalls[0].payload.messages[0].content;
  assert.match(system, /УСТНЫЙ/);
  assert.match(system, /Физиология/);

  // В журнал — длины, вердикт и длительность, а не текст ответа.
  const log = state.logs.find((entry) => entry.table === "ai_call_log");
  assert.ok(log);
  assert.equal(log.row.feature, "oral_exam");
  assert.equal(log.row.outcome, "ok");
  assert.equal(log.row.metadata.answer_len, ANSWER.length);
  assert.equal(log.row.metadata.question_len, QUESTION.length);
  assert.equal(log.row.metadata.verdict, "partial");
  assert.ok(Number.isFinite(log.row.latency_ms));

  const logged = JSON.stringify(state.logs);
  for (const secret of [QUESTION, REFERENCE, ANSWER]) {
    assert.equal(logged.includes(secret), false, "текст задания/эталона/ответа не попадает в журнал");
  }
  const returned = JSON.stringify(body);
  for (const secret of [QUESTION, REFERENCE, ANSWER]) {
    assert.equal(returned.includes(secret), false, "текст задания/эталона/ответа не попадает в ответ");
  }
  assert.equal(returned.includes(GRADE.partial.reason), true, "reason отдаётся клиенту как есть");
});

test("низкая уверенность модели — unsure, а не ложная точность", async () => {
  const state = setup({
    aiResponse: JSON.stringify({
      verdict: "correct",
      score: 100,
      confidence: 0.2,
      missing: "",
      reason: "похоже, но не уверен",
    }),
  });
  const app = await compose();

  const response = await post(app, goodBody(), state.env);
  assert.equal(response.status, 200);
  const data = (await response.json()).data;
  assert.equal(data.verdict, "unsure");
  assert.match(data.feedback, /Не удалось уверенно оценить/);
});

test("неразобранный ответ модели — 200 unsure, а не 500", async () => {
  const state = setup({ aiResponse: "модель написала прозу без JSON" });
  const app = await compose();

  const response = await post(app, goodBody(), state.env);
  assert.equal(response.status, 200);
  const data = (await response.json()).data;
  assert.equal(data.verdict, "unsure");
  assert.equal(data.score, 0);
  assert.deepEqual(data.missing, []);
  assert.equal(state.logs.at(-1).row.outcome, "error");
  assert.equal(state.logs.at(-1).row.error_code, "AI_GRADE_UNPARSED");
});

test("исчерпанная суточная квота oral_exam — 429 русским текстом, модель не зовётся", async () => {
  const state = setup({ quotaExhausted: true });
  const app = await compose();

  const response = await post(app, goodBody(), state.env);
  assert.equal(response.status, 429);
  const body = await response.json();
  assert.equal(body.error.code, "AI_DAILY_LIMIT");
  assert.match(body.error.message, /Дневной лимит/);
  assert.match(body.error.message, /40 в сутки/);

  assert.equal(state.aiCalls.length, 0, "квота проверяется до вызова модели");
  const log = state.logs.find((entry) => entry.table === "ai_call_log");
  assert.equal(log.row.outcome, "rate_limited");
  assert.equal(log.row.feature, "oral_exam");
});

test("всплеск запросов — 429 RATE_LIMIT без вызова модели", async () => {
  const state = setup({ burstExhausted: true });
  const app = await compose();

  const response = await post(app, goodBody(), state.env);
  assert.equal(response.status, 429);
  assert.equal((await response.json()).error.code, "RATE_LIMIT");
  assert.equal(state.aiCalls.length, 0);
});

test("нет ни Workers AI, ни Gemini — 503 AI_UNAVAILABLE, не 500 и без квоты", async () => {
  const state = setup({ env: {} });
  const app = await compose();

  const response = await post(app, goodBody(), state.env);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error.code, "AI_UNAVAILABLE");
  assert.match(body.error.message, /недоступна/);

  assert.equal(state.aiCalls.length, 0);
  assert.equal(state.rateCalls.filter((call) => call.key.startsWith("ai:day:")).length, 0, "503 не съедает квоту");
});

test("битый JSON — 400 и без модели", async () => {
  const state = setup();
  const app = await compose();

  const response = await post(app, "{не json", state.env);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "VALIDATION");
  assert.equal(state.aiCalls.length, 0);
});
