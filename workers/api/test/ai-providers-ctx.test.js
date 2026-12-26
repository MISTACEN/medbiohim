import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  generateWithFallback,
  requestExecutionContext,
  trackedGeneration,
} from "../src/routes/ai/helpers/providers.ts";

const source = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("F6: trackedGeneration принимает ctx и уводит пробу в waitUntil; вызывающие передают ExecutionContext", async () => {
  const providers = await source("../src/routes/ai/helpers/providers.ts");
  const execCtx = await source("../src/routes/ai/helpers/exec-context.ts");
  assert.match(execCtx, /export function requestExecutionContext/);
  assert.match(providers, /export \{ requestExecutionContext \} from "\.\/exec-context\.ts"/);
  assert.match(providers, /ctx\?: ExecutionContext,/);
  assert.match(providers, /ctx\.waitUntil\(probe\)/);
  // проба больше не висит «в воздухе»: промис уходит в waitUntil (или void без ctx)
  assert.match(providers, /function scheduleProviderProbe\(env: Env, ctx: ExecutionContext \| undefined/);
  for (const file of ["chat.ts", "conversations.ts", "explain.ts", "notes.ts", "breakdown.ts"]) {
    const text = await source(`../src/routes/ai/${file}`);
    assert.match(text, /requestExecutionContext\(c\)/, `${file}: ctx не передан в trackedGeneration`);
  }
  const chat = await source("../src/routes/ai/chat.ts");
  assert.equal((chat.match(/requestExecutionContext\(c\)/g) || []).length, 3, "chat.ts: три вызова trackedGeneration");
});

test("F6: requestExecutionContext безопасен вне воркера и не роняет ответ", () => {
  assert.equal(requestExecutionContext({}), undefined);
  assert.equal(requestExecutionContext(null), undefined);
  const throwing = { get executionCtx() { throw new Error("no execution ctx"); } };
  assert.equal(requestExecutionContext(throwing), undefined);
  const ctx = { waitUntil() {}, passThroughOnException() {} };
  assert.equal(requestExecutionContext({ executionCtx: ctx }), ctx);
});

test("F6: проба провайдера уходит в ctx.waitUntil при реальной попытке", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      choices: [{ message: { content: "ответ модели" } }],
      model: "gpt-test",
      usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
    }),
  });
  try {
    const scheduled = [];
    const ctx = { waitUntil(promise) { scheduled.push(promise); }, passThroughOnException() {} };
    const result = await trackedGeneration(
      { OPENAI_API_KEY: "test-key", OPENAI_MODEL: "gpt-test" },
      [{ role: "user", content: "привет" }],
      "auto",
      0.2,
      { route: "POST /ai/test", feature: "tutor_chat", userId: "u1" },
      undefined,
      undefined,
      undefined,
      undefined,
      ctx,
    );
    assert.equal(result.text, "ответ модели");
    assert.equal(result.provider, "openai");
    assert.equal(scheduled.length, 1, "проба должна была уйти в waitUntil");
    await scheduled[0];
    // usage провайдера не теряется и на основном пути
    assert.deepEqual(result.metadata?.usage, { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 });
  } finally {
    globalThis.fetch = original;
  }
});

test("F14: фолбэк Workers AI кладёт usage в metadata, если модель его прислала", async () => {
  const calls = [];
  const env = {
    AI: {
      run: async (model, input) => {
        calls.push({ model, input });
        return { response: "Привет из Workers AI", usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 } };
      },
    },
  };
  // Внешних провайдеров нет → generate() падает 503 → фолбэк Workers AI.
  const result = await generateWithFallback(env, [{ role: "user", content: "привет" }], "auto", 0.2);
  assert.equal(result.provider, "cloudflare");
  assert.equal(result.text, "Привет из Workers AI");
  assert.deepEqual(result.metadata?.usage, { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 });
  assert.equal(calls.length, 1);
});

test("F14: без usage в ответе Workers AI metadata не выдумывается", async () => {
  const env = { AI: { run: async () => ({ response: "без usage" }) } };
  const result = await generateWithFallback(env, [{ role: "user", content: "привет" }], "auto", 0.2);
  assert.equal(result.text, "без usage");
  assert.equal(result.metadata, undefined);
});
