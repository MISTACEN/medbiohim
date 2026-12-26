import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  AiChatApiError,
  GEMINI_DEFAULT_MODEL,
  PROVIDER_MODELS,
  STUDENT_PROVIDER_UNAVAILABLE_MESSAGE,
  createAiConversation,
  deleteAiConversation,
  getAiConversation,
  getAiProviderStatus,
  generateAiCompletion,
  OPENROUTER_BILLING_REASON,
  OPENROUTER_BILLING_STUDENT_MESSAGE,
  listAiConversations,
  resetOpenRouterBillingBlock,
  resolveProviderModel,
  sendAiMessage,
} from "../src/ai-chat.js";

const env = {
  SUPABASE_URL: "https://project-id.supabase.co",
  SUPABASE_ANON_KEY: "public-anon-key-for-test-only",
};
const userId = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";
const conversationId = "33333333-3333-4333-8333-333333333333";

function request(path = "/api/v1/ai/conversations", token = "valid-user-token") {
  return new Request(`https://api-shadow.example.test${path}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

function header(init, name) {
  const headers = init?.headers;
  if (headers instanceof Headers) return headers.get(name);
  const key = Object.keys(headers || {}).find((candidate) => candidate.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : null;
}

function response(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("provider status mirrors configured flags without exposing secret values", () => {
  const status = getAiProviderStatus({
    AI_BACKEND_REGION: "ru",
    AI_CHAT_PRIMARY_PROVIDER: "groq",
    GROQ_API_KEY: "secret-groq-value",
    GROQ_MODEL: "test-model",
    GEMINI_API_KEY: "secret-gemini-value",
    OPENROUTER_API_KEY: "secret-openrouter-value",
  });
  assert.equal(status.region, "ru");
  assert.equal(status.default, "groq");
  assert.equal(status.providers.groq.configured, true);
  assert.equal(status.providers.groq.available, true);
  assert.equal(status.providers.groq.model, "test-model");
  assert.equal(status.providers.openai.configured, false);
  const openai = getAiProviderStatus({ OPENAI_API_KEY: "secret-openai-value", OPENAI_MODEL: "gpt-4.1-mini" });
  assert.equal(openai.providers.openai.available, true);
  assert.equal(openai.providers.openai.model, "gpt-4.1-mini");
  assert.equal(JSON.stringify(openai).includes("secret-openai-value"), false);
  assert.equal(status.providers.gemini.configured, true);
  // Регион больше не выключает провайдера: прокси объявлен, но вызовы идут
  // напрямую в Google (P-189), и ключ из RU работает — это проверено живым
  // generateContent. Недоступность ловится живой пробой, а не флагом региона.
  assert.equal(status.providers.gemini.available, true);
  assert.match(status.providers.gemini.reason, /регион backend RU/i);
  assert.equal(getAiProviderStatus({ AI_BACKEND_REGION: "ru" }).providers.gemini.available, false,
    "без ключа провайдер недоступен");
  assert.equal(status.providers.openrouter.configured, false, "OpenRouter needs a model as well as a key");
  assert.equal(JSON.stringify(status).includes("secret-groq-value"), false);
});

test("Gemini доступен при ключе в любом регионе; причина объясняет прямой вызов", () => {
  const outsideRu = getAiProviderStatus({ AI_BACKEND_REGION: "us", GEMINI_API_KEY: "secret" });
  assert.equal(outsideRu.providers.gemini.available, true);
  const proxy = getAiProviderStatus({
    AI_BACKEND_REGION: "ru",
    GEMINI_API_KEY: "secret",
    GEMINI_VERCEL_PROXY_URL: "https://proxy.example.test/api/gemini",
    GEMINI_VERCEL_PROXY_SECRET: "secret-proxy",
  });
  assert.equal(proxy.providers.gemini.available, true);
});

test("conversation listing uses only the caller JWT and explicit owner filtering", async () => {
  let called = false;
  const result = await listAiConversations(request(), env, userId, async (url, init) => {
    called = true;
    const parsed = new URL(String(url));
    assert.equal(parsed.origin, "https://project-id.supabase.co");
    assert.equal(parsed.pathname, "/rest/v1/ai_conversations");
    assert.equal(parsed.searchParams.get("user_id"), `eq.${userId}`);
    assert.equal(parsed.searchParams.get("order"), "updated_at.desc");
    assert.equal(parsed.searchParams.get("limit"), "100");
    assert.equal(header(init, "authorization"), "Bearer valid-user-token");
    assert.equal(header(init, "apikey"), env.SUPABASE_ANON_KEY);
    assert.notEqual(header(init, "authorization"), "Bearer service_role");
    return response([{ id: conversationId, user_id: userId, title: "Test", provider: "auto" }]);
  });
  assert.equal(called, true);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].id, conversationId);
});

test("creating a conversation passes caller identity, normalized provider and sanitized title", async () => {
  let called = false;
  const result = await createAiConversation(request(), env, userId, {
    title: "  Гистология\n  кровь  ",
    provider: "groq",
    subject_slug: "histology",
  }, async (url, init) => {
    called = true;
    const parsed = new URL(String(url));
    assert.equal(parsed.pathname, "/rest/v1/ai_conversations");
    assert.equal(init.method, "POST");
    assert.equal(header(init, "authorization"), "Bearer valid-user-token");
    assert.match(header(init, "prefer"), /return=representation/);
    const row = JSON.parse(init.body);
    assert.deepEqual(row, {
      user_id: userId,
      title: "Гистология кровь",
      provider: "groq",
      subject_slug: "histology",
    });
    return response([{
      id: conversationId,
      title: row.title,
      provider: row.provider,
      subject_slug: row.subject_slug,
      created_at: "2026-10-14T00:00:00Z",
      updated_at: "2026-10-14T00:00:00Z",
    }], 201);
  });
  assert.equal(called, true);
  assert.equal(result.conversation.id, conversationId);
  assert.equal(result.conversation.provider, "groq");
});

test("unknown provider normalizes to auto and malformed subject/title fail validation", async () => {
  const normalized = await createAiConversation(request(), env, userId, { provider: "untrusted-provider" }, async (_url, init) => {
    const row = JSON.parse(init.body);
    assert.equal(row.provider, "auto");
    assert.equal(row.title, "Новый чат");
    return response([{ id: conversationId, ...row }], 201);
  });
  assert.equal(normalized.conversation.provider, "auto");

  await assert.rejects(
    createAiConversation(request(), env, userId, { title: 42 }, async () => { throw new Error("must not fetch"); }),
    (error) => error instanceof AiChatApiError && error.status === 422,
  );
  await assert.rejects(
    createAiConversation(request(), env, userId, { subject_slug: "../private" }, async () => { throw new Error("must not fetch"); }),
    (error) => error instanceof AiChatApiError && error.status === 422,
  );
});

test("conversation detail is filtered by user and messages are not fetched for an unowned conversation", async () => {
  let calls = 0;
  const result = await getAiConversation(request(), env, userId, conversationId, async (url, init) => {
    calls += 1;
    assert.equal(header(init, "authorization"), "Bearer valid-user-token");
    const parsed = new URL(String(url));
    assert.equal(parsed.searchParams.get("user_id"), `eq.${userId}`);
    if (parsed.pathname.endsWith("/ai_conversations")) {
      assert.equal(parsed.searchParams.get("id"), `eq.${conversationId}`);
      return response([{ id: conversationId, user_id: userId, title: "Mine" }]);
    }
    assert.equal(parsed.pathname, "/rest/v1/ai_messages");
    assert.equal(parsed.searchParams.get("conversation_id"), `eq.${conversationId}`);
    assert.equal(parsed.searchParams.get("user_id"), `eq.${userId}`);
    return response([{ id: "message-1", conversation_id: conversationId, user_id: userId, role: "user", content: "Hi" }]);
  });
  assert.equal(calls, 2);
  assert.equal(result.conversation.id, conversationId);
  assert.equal(result.messages.length, 1);

  let foreignMessageQuery = false;
  await assert.rejects(
    getAiConversation(request(), env, userId, otherId, async (url) => {
      const parsed = new URL(String(url));
      if (parsed.pathname.endsWith("/ai_conversations")) return response([]);
      foreignMessageQuery = true;
      return response([]);
    }),
    (error) => error instanceof AiChatApiError && error.status === 404,
  );
  assert.equal(foreignMessageQuery, false);
});

test("conversation deletion is owner-filtered and fails closed on redirects", async () => {
  const deleted = await deleteAiConversation(request(), env, userId, conversationId, async (url, init) => {
    const parsed = new URL(String(url));
    assert.equal(init.method, "DELETE");
    assert.equal(parsed.pathname, "/rest/v1/ai_conversations");
    assert.equal(parsed.searchParams.get("id"), `eq.${conversationId}`);
    assert.equal(parsed.searchParams.get("user_id"), `eq.${userId}`);
    assert.equal(header(init, "authorization"), "Bearer valid-user-token");
    assert.match(header(init, "prefer"), /return=minimal/);
    return new Response(null, { status: 204 });
  });
  assert.deepEqual(deleted, { deleted: true });

  await assert.rejects(
    listAiConversations(request(), env, userId, async () => new Response(null, { status: 302, headers: { location: "https://attacker.invalid" } })),
    (error) => error instanceof AiChatApiError && error.status === 503,
  );
});

test("AI REST operations reject missing caller tokens and insecure/unconfigured project URLs", async () => {
  await assert.rejects(
    listAiConversations(request("/api/v1/ai/conversations", ""), env, userId, async () => { throw new Error("must not fetch"); }),
    (error) => error instanceof AiChatApiError && error.status === 401,
  );
  await assert.rejects(
    listAiConversations(request(), { ...env, SUPABASE_URL: "http://project-id.supabase.co" }, userId, async () => { throw new Error("must not fetch"); }),
    (error) => error instanceof AiChatApiError && error.status === 503,
  );
});


test("AI message execution stores both turns under the caller identity", async () => {
  const envWithProvider = {
    ...env,
    GROQ_API_KEY: "test-provider-secret",
    GROQ_MODEL: "test-groq-model",
    AI_CHAT_PRIMARY_PROVIDER: "groq",
  };
  const calls = [];
  const result = await sendAiMessage(request(), envWithProvider, userId, conversationId, {
    content: "Объясни гемоглобин",
    provider: "auto",
    subject_slug: "histology",
  }, async (url, init) => {
    const parsed = new URL(String(url));
    calls.push({ url: parsed, method: init.method, headers: init.headers, body: init.body });
    if (parsed.hostname === "api.groq.com") {
      assert.equal(parsed.pathname, "/openai/v1/chat/completions");
      assert.equal(init.method, "POST");
      assert.equal(header(init, "authorization"), "Bearer test-provider-secret");
      const body = JSON.parse(init.body);
      assert.equal(body.model, "test-groq-model");
      assert.ok(body.messages.some((message) => message.role === "user" && message.content === "Объясни гемоглобин"));
      return response({ model: "test-groq-model", choices: [{ message: { content: "Гемоглобин переносит кислород." } }] });
    }
    assert.equal(parsed.origin, "https://project-id.supabase.co");
    assert.equal(header(init, "authorization"), "Bearer valid-user-token");
    assert.equal(header(init, "apikey"), env.SUPABASE_ANON_KEY);
    if (parsed.pathname.endsWith("/ai_conversations") && init.method === "GET") {
      assert.equal(parsed.searchParams.get("user_id"), `eq.${userId}`);
      assert.equal(parsed.searchParams.get("id"), `eq.${conversationId}`);
      return response([{ id: conversationId, user_id: userId, title: "Новый чат", provider: "auto", subject_slug: "histology" }]);
    }
    if (parsed.pathname.endsWith("/ai_messages") && init.method === "POST") {
      const body = JSON.parse(init.body);
      assert.equal(body.user_id, userId);
      assert.equal(body.conversation_id, conversationId);
      if (body.role === "user") return response([{ id: "message-user", ...body }], 201);
      assert.equal(body.provider, "groq");
      return response([{ id: "message-assistant", ...body }], 201);
    }
    if (parsed.pathname.endsWith("/ai_messages") && init.method === "GET") {
      assert.equal(parsed.searchParams.get("user_id"), `eq.${userId}`);
      return response([{ role: "user", content: "Объясни гемоглобин" }]);
    }
    if (parsed.pathname.endsWith("/ai_conversations") && init.method === "PATCH") {
      const body = JSON.parse(init.body);
      assert.equal(body.provider, "groq");
      assert.equal(body.model, "test-groq-model");
      return new Response(null, { status: 204 });
    }
    throw new Error("Unexpected request in test");
  });
  assert.equal(result.assistant_message.content, "Гемоглобин переносит кислород.");
  assert.equal(result.assistant_message.provider, "groq");
  assert.equal(result.conversation.provider, "groq");
  assert.equal(calls.length, 6);
});


test("OpenAI adapter uses server-side API key and the configured model", async () => {
  const openaiEnv = {
    ...env,
    OPENAI_API_KEY: "test-openai-key",
    OPENAI_MODEL: "gpt-4.1-mini",
    AI_CHAT_PRIMARY_PROVIDER: "openai",
  };
  const result = await sendAiMessage(request(), openaiEnv, userId, conversationId, {
    content: "Объясни гемоглобин",
    provider: "openai",
  }, async (url, init) => {
    const parsed = new URL(String(url));
    if (parsed.hostname === "api.openai.com") {
      assert.equal(parsed.pathname, "/v1/chat/completions");
      assert.equal(header(init, "authorization"), "Bearer test-openai-key");
      const body = JSON.parse(init.body);
      assert.equal(body.model, "gpt-4.1-mini");
      assert.ok(body.messages.some((message) => message.role === "user" && message.content === "Объясни гемоглобин"));
      return response({ model: "gpt-4.1-mini", choices: [{ message: { content: "Гемоглобин переносит кислород." } }] });
    }
    assert.equal(parsed.origin, "https://project-id.supabase.co");
    if (parsed.pathname.endsWith("/ai_conversations") && init.method === "GET") {
      return response([{ id: conversationId, user_id: userId, title: "Новый чат", provider: "openai" }]);
    }
    if (parsed.pathname.endsWith("/ai_messages") && init.method === "GET") {
      return response([{ role: "user", content: "Объясни гемоглобин" }]);
    }
    if (parsed.pathname.endsWith("/ai_messages") && init.method === "POST") {
      const body = JSON.parse(init.body);
      return response([{ id: body.role === "user" ? "u1" : "a1", ...body }], 201);
    }
    if (parsed.pathname.endsWith("/ai_conversations") && init.method === "PATCH") return new Response(null, { status: 204 });
    assert.fail("Unexpected request: " + parsed.pathname);
  });
  assert.equal(result.assistant_message.provider, "openai");
  assert.match(result.assistant_message.content, /переносит кислород/);
});

test("AI message execution fails closed when no provider is configured", async () => {
  let providerCalled = false;
  await assert.rejects(
    sendAiMessage(request(), env, userId, conversationId, { content: "Привет" }, async (url) => {
      const parsed = new URL(String(url));
      if (parsed.pathname.endsWith("/ai_conversations")) {
        return response([{ id: conversationId, user_id: userId, title: "Новый чат", provider: "auto" }]);
      }
      if (parsed.hostname !== "project-id.supabase.co") providerCalled = true;
      return response([]);
    }),
    (error) => error instanceof AiChatApiError && error.status === 503 && error.code === "AI_NOT_CONFIGURED",
  );
  assert.equal(providerCalled, false);
});

test("AI message rejects empty/oversized input before making requests", async () => {
  let called = false;
  await assert.rejects(
    sendAiMessage(request(), { ...env, GROQ_API_KEY: "test" }, userId, conversationId, { content: " " }, async () => {
      called = true; return response([]);
    }),
    (error) => error instanceof AiChatApiError && error.status === 422,
  );
  assert.equal(called, false);
});


test("Gemini adapter uses the API-key header and maps chat history to generateContent", async () => {
  const geminiEnv = {
    ...env,
    GEMINI_API_KEY: "test-gemini-key",
    GEMINI_MODEL: "gemini-2.0-flash",
    AI_BACKEND_REGION: "eu",
    AI_CHAT_PRIMARY_PROVIDER: "gemini",
  };
  const result = await sendAiMessage(request(), geminiEnv, userId, conversationId, { content: "Что такое гемоглобин?", provider: "auto" }, async (url, init) => {
    const parsed = new URL(String(url));
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      assert.equal(parsed.pathname, "/v1beta/models/gemini-2.0-flash:generateContent");
      assert.equal(header(init, "x-goog-api-key"), "test-gemini-key");
      const body = JSON.parse(init.body);
      assert.ok(body.contents.some((item) => item.role === "user" && item.parts[0].text === "Что такое гемоглобин?"));
      return response({ candidates: [{ content: { parts: [{ text: "Белок эритроцитов, переносящий кислород." }] } }] });
    }
    const dataUrl = parsed.pathname;
    assert.equal(parsed.origin, "https://project-id.supabase.co");
    if (dataUrl.endsWith("/ai_conversations") && init.method === "GET") return response([{ id: conversationId, user_id: userId, title: "Новый чат", provider: "auto" }]);
    if (dataUrl.endsWith("/ai_messages") && init.method === "GET") return response([{ role: "user", content: "Что такое гемоглобин?" }]);
    if (dataUrl.endsWith("/ai_messages") && init.method === "POST") {
      const body = JSON.parse(init.body);
      return response([{ id: body.role === "user" ? "u1" : "a1", ...body }], 201);
    }
    if (dataUrl.endsWith("/ai_conversations") && init.method === "PATCH") return new Response(null, { status: 204 });
    assert.fail("Unexpected request: " + parsed.pathname);
  });
  assert.equal(result.assistant_message.provider, "gemini");
  assert.match(result.assistant_message.content, /переносящий кислород/);
});

test("GigaChat adapter exchanges OAuth credentials without exposing them to the browser", async () => {
  const gigaEnv = {
    ...env,
    GIGACHAT_CREDENTIALS: "test-basic-credentials",
    GIGACHAT_SCOPE: "GIGACHAT_API_PERS",
    GIGACHAT_MODEL: "GigaChat",
    AI_CHAT_PRIMARY_PROVIDER: "gigachat",
  };
  const result = await sendAiMessage(request(), gigaEnv, userId, conversationId, { content: "Объясни гемоглобин", provider: "auto" }, async (url, init) => {
    const parsed = new URL(String(url));
    if (parsed.hostname === "ngw.devices.sberbank.ru") {
      assert.equal(parsed.pathname, "/api/v2/oauth");
      assert.equal(header(init, "authorization"), "Basic test-basic-credentials");
      assert.ok(header(init, "RqUID"));
      assert.equal(String(init.body), "scope=GIGACHAT_API_PERS");
      return response({ access_token: "test-access-token" });
    }
    if (parsed.hostname === "gigachat.devices.sberbank.ru") {
      assert.equal(parsed.pathname, "/api/v1/chat/completions");
      assert.equal(header(init, "authorization"), "Bearer test-access-token");
      return response({ model: "GigaChat", choices: [{ message: { content: "Гемоглобин переносит кислород." } }] });
    }
    assert.equal(parsed.origin, "https://project-id.supabase.co");
    if (parsed.pathname.endsWith("/ai_conversations") && init.method === "GET") return response([{ id: conversationId, user_id: userId, title: "Новый чат", provider: "auto" }]);
    if (parsed.pathname.endsWith("/ai_messages") && init.method === "GET") return response([{ role: "user", content: "Объясни гемоглобин" }]);
    if (parsed.pathname.endsWith("/ai_messages") && init.method === "POST") {
      const body = JSON.parse(init.body);
      return response([{ id: body.role === "user" ? "u1" : "a1", ...body }], 201);
    }
    if (parsed.pathname.endsWith("/ai_conversations") && init.method === "PATCH") return new Response(null, { status: 204 });
    assert.fail("Unexpected request: " + parsed.pathname);
  });
  assert.equal(result.assistant_message.provider, "gigachat");
  assert.match(result.assistant_message.content, /переносит кислород/);
});

test("stateless grounded completion uses configured provider without a conversation write", async () => {
  const result = await generateAiCompletion({
    AI_CHAT_PRIMARY_PROVIDER: "groq",
    GROQ_API_KEY: "test-only-groq-key",
    GROQ_MODEL: "test-model",
  }, [
    { role: "system", content: "Only use supplied context." },
    { role: "user", content: "Explain the topic from context." },
  ], "auto", async (url, init) => {
    const parsed = new URL(String(url));
    assert.equal(parsed.toString(), "https://api.groq.com/openai/v1/chat/completions");
    assert.equal(header(init, "authorization"), "Bearer test-only-groq-key");
    const body = JSON.parse(init.body);
    assert.equal(body.model, "test-model");
    assert.equal(body.messages.length, 2);
    return response({ choices: [{ message: { content: "A grounded answer." } }], model: "test-model" });
  });
  assert.deepEqual(result, {
    content: "A grounded answer.",
    provider: "groq",
    model: "test-model",
  });
});

test("stateless grounded completion fails over without exposing provider diagnostics", async () => {
  const calls = [];
  const result = await generateAiCompletion({
    AI_CHAT_PRIMARY_PROVIDER: "groq",
    GROQ_API_KEY: "test-only-groq-key",
    OPENAI_API_KEY: "test-only-openai-key",
  }, [{ role: "user", content: "Context-grounded question." }], "auto", async (url, init) => {
    const parsed = new URL(String(url));
    calls.push(parsed.hostname);
    if (parsed.hostname === "api.groq.com") {
      return response({ error: { message: "private upstream diagnostic" } }, 500);
    }
    assert.equal(parsed.hostname, "api.openai.com");
    assert.equal(header(init, "authorization"), "Bearer test-only-openai-key");
    return response({ choices: [{ message: { content: "Fallback answer." } }], model: "gpt-4.1-mini" });
  });
  assert.deepEqual(calls, ["api.groq.com", "api.openai.com"]);
  assert.equal(result.provider, "openai");
  assert.equal(result.content, "Fallback answer.");
});

test("stateless grounded completion refuses malformed prompts and does not expose configured keys", async () => {
  let calls = 0;
  await assert.rejects(
    generateAiCompletion({ GROQ_API_KEY: "test-only-key" }, [{ role: "tool", content: "bad role" }], "auto", async () => {
      calls += 1;
      throw new Error("must not call provider");
    }),
    (error) => error instanceof AiChatApiError && error.code === "VALIDATION_ERROR",
  );
  assert.equal(calls, 0);
  await assert.rejects(
    generateAiCompletion({}, [{ role: "user", content: "question" }], "auto", async () => {
      calls += 1;
      throw new Error("must not call provider");
    }),
    (error) => error instanceof AiChatApiError && error.code === "AI_NOT_CONFIGURED"
      && !error.message.includes("test-only-key"),
  );
  assert.equal(calls, 0);
});

/**
 * Живые имена моделей. Каталог статический, поэтому проверяем ровно то, что
 * проверено живыми запросами: мёртвые имена не должны возвращаться в выбор
 * тьютора, а дефолт Gemini обязан быть рабочей моделью.
 */
test("каталог моделей не содержит снятых имён, а дефолт Gemini — живой", () => {
  const dead = [
    "gemini-2.0-flash",
    "gemini-2.5-flash",
    "anthropic/claude-3.5-haiku",
    "llama-3.3-70b-versatile",
    "llama-3.1-8b-instant",
  ];
  const all = Object.values(PROVIDER_MODELS).flat();
  for (const model of dead) {
    assert.equal(all.includes(model), false, `в каталоге осталась снятая модель: ${model}`);
  }
  assert.equal(GEMINI_DEFAULT_MODEL, "gemini-3.5-flash-lite");
  assert.deepEqual(PROVIDER_MODELS.gemini, ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-flash-latest"]);
  // Порядок — от дешёвой к дорогой; vision-модель OpenRouter идёт первой.
  assert.equal(PROVIDER_MODELS.openrouter[0], "google/gemini-3.8-flash");
  assert.ok(PROVIDER_MODELS.openrouter.includes("openai/gpt-4o"));
  // Дефолт статуса совпадает с дефолтом каталога, даже если env пуст.
  assert.equal(getAiProviderStatus({ GEMINI_API_KEY: "k" }).providers.gemini.model, GEMINI_DEFAULT_MODEL);
});

/**
 * Неизвестная модель — не ошибка: вызывающий оставляет env-дефолт провайдера.
 * Иначе модель, снятая провайдером, роняла ответ из-за устаревшего кэша UI.
 */
test("resolveProviderModel отдаёт env-дефолт вместо ошибки на неизвестной модели", () => {
  assert.equal(resolveProviderModel({}, "gemini", "gemini-2.0-flash"), null);
  assert.equal(resolveProviderModel({}, "gemini", "нет-такой-модели"), null);
  assert.equal(resolveProviderModel({}, "неизвестный", "gpt-4o"), null);
  assert.equal(resolveProviderModel({}, "gemini", ""), null);
  // Живая модель из каталога и модель из env провайдера проходят.
  assert.equal(resolveProviderModel({}, "gemini", "gemini-3.5-flash-lite"), "gemini-3.5-flash-lite");
  assert.equal(resolveProviderModel({ GEMINI_MODEL: "gemini-3.6-flash" }, "gemini", "gemini-3.6-flash"), "gemini-3.6-flash");
  // Живой список (allowed) тоже валиден: он подменяет статический каталог.
  assert.equal(resolveProviderModel({}, "openrouter", "some/new-model", ["some/new-model"]), "some/new-model");
});

/** Ответ на живую модель: устаревший id из UI не уходит в провайдер вообще. */
test("устаревшая модель из запроса подменяется живым дефолтом провайдера", async () => {
  const calls = [];
  const result = await generateAiCompletion(
    {
      AI_BACKEND_REGION: "us",
      AI_CHAT_PRIMARY_PROVIDER: "gemini",
      GEMINI_API_KEY: "test-only-gemini-key",
    },
    [{ role: "user", content: "Что такое митоз?" }],
    "gemini",
    async (url) => {
      calls.push(new URL(String(url)).pathname);
      return response({
        candidates: [{ content: { parts: [{ text: "Митоз — деление клетки." }] } }],
        model: GEMINI_DEFAULT_MODEL,
      });
    },
    { model: "gemini-2.0-flash" },
  );
  assert.deepEqual(calls, [`/v1beta/models/${GEMINI_DEFAULT_MODEL}:generateContent`]);
  assert.equal(result.model, GEMINI_DEFAULT_MODEL);
});

/**
 * OpenRouter без средств отвечает 402 — это не сбой модели. Провайдер честно
 * помечается недоступным с русской причиной, и в цепочку больше не ставится.
 */
test("OpenRouter 402 помечает провайдера недоступным, а не ретраит другие модели", async () => {
  resetOpenRouterBillingBlock();
  const env402 = { OPENROUTER_API_KEY: "test-only-openrouter-key", OPENROUTER_MODEL: "openai/gpt-4o-mini" };
  let calls = 0;
  await assert.rejects(
    generateAiCompletion(
      env402,
      [{ role: "user", content: "вопрос" }],
      "openrouter",
      async () => { calls += 1; return response({ error: { message: "Insufficient credits" } }, 402); },
    ),
    (error) => error instanceof AiChatApiError
      && error.code === "AI_BILLING"
      && error.status === 402
      && error.message === OPENROUTER_BILLING_STUDENT_MESSAGE
      && error.message !== OPENROUTER_BILLING_REASON
      && !/пополните/i.test(error.message)
      && !/баланс/i.test(error.message)
      && !/402/.test(error.message),
  );
  assert.equal(calls, 1, "402 не должен повторяться другими моделями");
  const status = getAiProviderStatus(env402);
  assert.equal(status.providers.openrouter.available, false);
  assert.match(status.providers.openrouter.reason, /402/);
  // Провайдер не ставится в цепочку: следующая попытка уже не идёт в OpenRouter.
  assert.equal(getAiProviderStatus(env402).providers.openrouter.configured, true);
  resetOpenRouterBillingBlock();
});

/**
 * pack-375: 503 AI_PROVIDER_UNAVAILABLE для выбранного недоступного провайдера
 * не должен пересказывать студенту админский reason (напр. «пополните баланс»).
 */
test("503 AI_PROVIDER_UNAVAILABLE: студенту нейтральный текст, reason провайдера остаётся в диагностике", async () => {
  resetOpenRouterBillingBlock();
  const env402 = { OPENROUTER_API_KEY: "test-only-openrouter-key", OPENROUTER_MODEL: "openai/gpt-4o-mini" };
  // 402 помечает OpenRouter недоступным на час — дальше запросы к нему режутся до сети.
  await assert.rejects(
    generateAiCompletion(
      env402,
      [{ role: "user", content: "вопрос" }],
      "openrouter",
      async () => response({ error: { message: "Insufficient credits" } }, 402),
    ),
    (error) => error instanceof AiChatApiError && error.code === "AI_BILLING",
  );
  let calls = 0;
  await assert.rejects(
    generateAiCompletion(
      env402,
      [{ role: "user", content: "вопрос" }],
      "openrouter",
      async () => { calls += 1; return response({ choices: [{ message: { content: "не должно вызываться" } }] }, 200); },
    ),
    (error) => error instanceof AiChatApiError
      && error.status === 503
      && error.code === "AI_PROVIDER_UNAVAILABLE"
      && error.message === STUDENT_PROVIDER_UNAVAILABLE_MESSAGE
      && !/пополните/i.test(error.message)
      && !/баланс/i.test(error.message)
      && !/402/.test(error.message)
      && !/OpenRouter/i.test(error.message),
  );
  assert.equal(calls, 0, "заблокированный провайдер не должен вызываться");
  const status = getAiProviderStatus(env402);
  assert.match(status.providers.openrouter.reason, /402/);
  assert.match(status.providers.openrouter.reason, /нет средств/);
  resetOpenRouterBillingBlock();

  // Все места выдачи 503 AI_PROVIDER_UNAVAILABLE в файле (generateAiCompletion,
  // sendAiMessage и адаптер GigaChat) несут нейтральную константу, а не
  // known.reason и не имя провайдера.
  const source = await readFile(new URL("../src/ai-chat.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /AI_PROVIDER_UNAVAILABLE",\s*known\.reason/);
  const unavailableThrows = [...source.matchAll(
    /new AiChatApiError\(\s*503\s*,\s*["']AI_PROVIDER_UNAVAILABLE["']\s*,\s*([\s\S]*?)\)\s*;/g,
  )];
  assert.ok(unavailableThrows.length >= 3, "все три 503 AI_PROVIDER_UNAVAILABLE должны быть в проверке");
  for (const [, message] of unavailableThrows) {
    assert.equal(
      message.trim(),
      "STUDENT_PROVIDER_UNAVAILABLE_MESSAGE",
      "503 AI_PROVIDER_UNAVAILABLE должен нести нейтральную константу, а не: " + message.trim(),
    );
    assert.doesNotMatch(message, /known\.reason|GigaChat|OpenRouter|Gemini|Groq/i);
  }
  assert.match(source, /AI_PROVIDER_UNAVAILABLE",\s*STUDENT_PROVIDER_UNAVAILABLE_MESSAGE/);
});

test("BYOM anthropic: фото не уходят в Claude Messages API — images_dropped=true, payload без картинок", async () => {
  const IMAGE = "data:image/png;base64,AAAA";
  let seen = null;
  const result = await generateAiCompletion(
    {},
    [{ role: "user", content: "Что на снимке?" }],
    "custom",
    async (url, init) => {
      seen = { url: String(url), body: JSON.parse(init.body) };
      return response({ content: [{ type: "text", text: "Ответ" }], model: "claude-test" });
    },
    {
      userOverride: { key: "test-only-key", base: "https://anthropic.example.test", model: "claude-test", provider: "anthropic" },
      images: [IMAGE],
    },
  );
  assert.equal(result.provider, "custom");
  assert.equal(result.content, "Ответ");
  assert.equal(result.images_dropped, true, "фото потеряны — флаг наружу");
  assert.match(seen.url, /\/v1\/messages$/);
  assert.equal(typeof seen.body.messages[0].content, "string", "сообщение уходит без image-блоков");
});

test("BYOM anthropic без фото: images_dropped не выставляется", async () => {
  const result = await generateAiCompletion(
    {},
    [{ role: "user", content: "Просто вопрос" }],
    "custom",
    async () => response({ content: [{ type: "text", text: "Ответ" }], model: "claude-test" }),
    { userOverride: { key: "test-only-key", base: "https://anthropic.example.test", model: "claude-test", provider: "anthropic" } },
  );
  assert.equal(result.provider, "custom");
  assert.equal(result.images_dropped, undefined);
});
