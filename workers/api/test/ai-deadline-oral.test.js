import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { aiRunText } from "../src/routes/diagnosticum/ai-grade.ts";

const source = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("F7: open-answer-ai задаёт абсолютный дедлайн и передаёт его в aiRunText", async () => {
  const route = await source("../src/routes/tests/open-answer-ai.ts");
  assert.match(route, /const deadlineAt = Date\.now\(\) \+ timeoutMs;/);
  assert.match(route, /timeoutMs,\n\s+deadlineAt,/);
  assert.match(route, /15_000|15000/);
  const grade = await source("../src/routes/diagnosticum/ai-grade.ts");
  assert.match(grade, /deadlineAt\?: number;/);
  assert.match(grade, /const perModelTimeout = Math\.max\(1, Math\.min\(timeoutMs, left\)\);/);
  assert.match(grade, /deadlineMs: deadlineAt/);
});

test("F7: висящий Workers AI не перебирает все модели после дедлайна", async () => {
  let calls = 0;
  const env = {
    AI: {
      run: () => {
        calls += 1;
        return new Promise(() => {}); // «висит»
      },
    },
    CLOUDFLARE_AI_MODEL: "@cf/test/slow",
  };
  const started = Date.now();
  const result = await aiRunText({
    system: "s",
    user: "u",
    env,
    maxTokens: 100,
    timeoutMs: 500,
    deadlineAt: Date.now() + 500,
  });
  const elapsed = Date.now() - started;
  assert.equal(result.text, null);
  assert.ok(calls <= 2, `моделей опрошено ${calls} (ожидалось ≤ 2)`);
  assert.ok(elapsed < 1500, `вызов длился ${elapsed} мс (ожидалось ~500)`);
});

test("F7: после дедлайна Gemini не вызывается вовсе", async () => {
  const original = globalThis.fetch;
  let fetched = 0;
  globalThis.fetch = async () => {
    fetched += 1;
    return new Response("{}", { status: 500 });
  };
  try {
    const result = await aiRunText({
      system: "s",
      user: "u",
      env: { GEMINI_API_KEY: "test-key" },
      maxTokens: 100,
      timeoutMs: 1000,
      deadlineAt: Date.now() - 10,
    });
    assert.equal(result.text, null);
    assert.equal(fetched, 0, "fetch к Gemini не должен был уйти");
  } finally {
    globalThis.fetch = original;
  }
});
