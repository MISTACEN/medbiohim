import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { generateWithFallback } from "../src/routes/ai/helpers/providers.ts";

const messages = [{ role: "user", content: "привет" }];
const IMAGE = "data:image/png;base64,AAAA";

test("F13: фолбэк Workers AI помечает потерю фото в metadata (images)", async () => {
  const env = { AI: { run: async () => ({ response: "ответ" }) } };
  // Внешних провайдеров нет → generate() падает → фолбэк Workers AI.
  const result = await generateWithFallback(
    env, messages, "auto", 0.2, undefined, undefined, undefined, undefined, [IMAGE],
  );
  assert.equal(result.provider, "cloudflare");
  assert.equal(result.text, "ответ");
  assert.equal(result.metadata?.images_dropped, true);
});

test("F13: без images флаг images_dropped не выдумывается", async () => {
  const env = { AI: { run: async () => ({ response: "ответ" }) } };
  const result = await generateWithFallback(env, messages, "auto", 0.2);
  assert.equal(result.provider, "cloudflare");
  assert.equal(result.metadata?.images_dropped, undefined);
});

test("F13: фолбэк Workers AI с usage — в metadata лежат usage и images_dropped (F14 не сломан)", async () => {
  const usage = { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 };
  const env = { AI: { run: async () => ({ response: "ответ", usage }) } };
  const result = await generateWithFallback(
    env, messages, "auto", 0.2, undefined, undefined, undefined, undefined, [IMAGE],
  );
  assert.equal(result.provider, "cloudflare");
  assert.deepEqual(result.metadata?.usage, usage);
  assert.equal(result.metadata?.images_dropped, true);
});

test("F13: conversations.ts прокидывает images_dropped в metadata assistant-сообщения и в ответ ok", async () => {
  const text = await readFile(new URL("../src/routes/ai/conversations.ts", import.meta.url), "utf8");
  assert.match(text, /imagesDropped = Boolean\(\(generated\.metadata as any\)\?\.images_dropped\)/);
  assert.match(text, /metadata:\s*\{\s*mode:\s*"api"[\s\S]*?images_dropped/);
  assert.match(text, /ok\(\{[\s\S]*?images_dropped/);
});
