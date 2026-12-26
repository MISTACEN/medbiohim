/**
 * REVIEW53 Low (F13, BYOM anthropic): ai-chat.js Claude-ветка картинок не получает и
 * возвращает images_dropped: true; workers:generate() обязан донести это до metadata
 * (conversations.ts читает generated.metadata.images_dropped). Проверяем проброс на
 * настоящем providers.ts с заглушкой модуля integrations.
 *
 * Run: node --test test/ai-vision-dropped-provider.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const STATE = { calls: [], result: null, error: null };
const AI_CHAT_STUB = `
export async function generateAiCompletion(env, messages, preferred, fetcher, options) {
  const state = globalThis.__MBH_VISDROP__;
  state.calls.push({ preferred, options });
  if (state.error) throw state.error;
  return state.result;
}
`;
globalThis.__MBH_VISDROP__ = STATE;

const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith("/workers/api/src/lib/legacy-ports/ai-chat.js")) {
      return { format: "module", source: AI_CHAT_STUB, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

const { generate } = await import("../src/routes/ai/helpers/providers.ts");

const IMAGE = "data:image/png;base64,AAAA";
const MESSAGES = [{ role: "user", content: "Что на фото?" }];

test("REVIEW53: провайдер вернул images_dropped при непустых images → metadata.images_dropped", async () => {
  STATE.calls.length = 0;
  STATE.error = null;
  STATE.result = { content: "Ответ", provider: "custom", model: "claude-test", images_dropped: true };

  const result = await generate({}, MESSAGES, "custom", 0.2, undefined, undefined, undefined, undefined, [IMAGE]);

  assert.equal(result.text, "Ответ");
  assert.equal(result.provider, "custom");
  assert.equal(result.metadata?.images_dropped, true, "флаг потери фото доходит до conversations.ts");
  assert.deepEqual(STATE.calls[0].options.images, [IMAGE], "картинки переданы в generateAiCompletion");
});

test("REVIEW53: без images флаг images_dropped не выставляется, даже если провайдер его вернул", async () => {
  STATE.error = null;
  STATE.result = { content: "Ответ", provider: "custom", model: "claude-test", images_dropped: true };

  const result = await generate({}, MESSAGES, "custom", 0.2);

  assert.equal(result.metadata?.images_dropped, undefined);
});

test("REVIEW53: images есть, провайдер не сообщил — лишнего флага нет (usage сохраняется)", async () => {
  STATE.error = null;
  STATE.result = {
    content: "Ответ",
    provider: "gemini",
    model: "gemini-test",
    usage: { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 },
  };

  const result = await generate({}, MESSAGES, "gemini", 0.2, undefined, undefined, undefined, undefined, [IMAGE]);

  assert.deepEqual(result.metadata?.usage, { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 });
  assert.equal(result.metadata?.images_dropped, undefined);
});
