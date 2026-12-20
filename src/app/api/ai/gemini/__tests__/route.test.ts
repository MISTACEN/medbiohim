import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * POST /api/ai/gemini — Vercel-прокси Gemini для воркера (P-189 / pack-160).
 *
 * Раньше `body.max_tokens` игнорировался (жёстко GEMINI_MAX_OUTPUT_TOKENS):
 * Vision просил 8000 и обрезался, проверка ответа просила 32 и генерила до
 * 2048. Теперь max_tokens из тела применяется с клампом 1..8192.
 */

type RouteModule = typeof import("@/app/api/ai/gemini/route");

const SECRET = "proxy-secret";

async function loadRoute(): Promise<RouteModule> {
  vi.resetModules();
  return import("@/app/api/ai/gemini/route");
}

function proxyRequest(body: unknown, auth = `Bearer ${SECRET}`) {
  const headers = new Headers({ "content-type": "application/json" });
  if (auth) headers.set("authorization", auth);
  return new NextRequest("http://localhost:3000/api/ai/gemini", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function geminiOk(text = "ответ") {
  return jsonResponse({
    steps: [{ type: "model_output", content: [{ type: "text", text }] }],
  });
}

function stubFetch(reply: (url: string, init?: RequestInit) => Response = () => geminiOk()) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => reply(String(input), init));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function sentGenerationConfig(fetchMock: ReturnType<typeof stubFetch>) {
  const [, init] = fetchMock.mock.calls[0];
  return JSON.parse(String(init?.body)).generation_config;
}

const MESSAGES = [{ role: "user", content: "2+2?" }];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("POST /api/ai/gemini: гейты прокси и max_tokens", () => {
  it("без совпадающего секрета — 401 и запрос к Google не уходит", async () => {
    vi.stubEnv("GEMINI_VERCEL_PROXY_SECRET", SECRET);
    vi.stubEnv("GEMINI_API_KEY", "google-key");
    const fetchMock = stubFetch();
    const { POST } = await loadRoute();

    const response = await POST(proxyRequest({ model: "gemini-3.5-flash-lite", messages: MESSAGES }, "Bearer wrong"));

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("применяет body.max_tokens: Vision просит 8000 — прокси не режет до 2048", async () => {
    vi.stubEnv("GEMINI_VERCEL_PROXY_SECRET", SECRET);
    vi.stubEnv("GEMINI_API_KEY", "google-key");
    vi.stubEnv("GEMINI_MAX_OUTPUT_TOKENS", "2048");
    const fetchMock = stubFetch();
    const { POST } = await loadRoute();

    const response = await POST(proxyRequest({ model: "gemini-3.5-flash-lite", max_tokens: 8000, messages: MESSAGES }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ text: "ответ", model: "gemini-3.5-flash-lite" });
    expect(sentGenerationConfig(fetchMock).max_output_tokens).toBe(8000);
  });

  it("применяет маленький body.max_tokens: проверка ответа просит 32 — прокси не генерит до 2048", async () => {
    vi.stubEnv("GEMINI_VERCEL_PROXY_SECRET", SECRET);
    vi.stubEnv("GEMINI_API_KEY", "google-key");
    const fetchMock = stubFetch();
    const { POST } = await loadRoute();

    const response = await POST(proxyRequest({ model: "gemini-3.5-flash-lite", max_tokens: 32, messages: MESSAGES }));

    expect(response.status).toBe(200);
    expect(sentGenerationConfig(fetchMock).max_output_tokens).toBe(32);
  });

  it("клампит body.max_tokens в 1..8192", async () => {
    vi.stubEnv("GEMINI_VERCEL_PROXY_SECRET", SECRET);
    vi.stubEnv("GEMINI_API_KEY", "google-key");
    const { POST } = await loadRoute();

    for (const [requested, expected] of [
      [100000, 8192],
      [8193, 8192],
      [8192, 8192],
      [1, 1],
      [0, 1],
      [-5, 1],
    ] as const) {
      const fetchMock = stubFetch();
      const response = await POST(proxyRequest({ model: "gemini-3.5-flash-lite", max_tokens: requested, messages: MESSAGES }));
      expect(response.status).toBe(200);
      expect(sentGenerationConfig(fetchMock).max_output_tokens).toBe(expected);
    }
  });

  it("без body.max_tokens берёт GEMINI_MAX_OUTPUT_TOKENS, иначе 2048; мусор игнорируется", async () => {
    vi.stubEnv("GEMINI_VERCEL_PROXY_SECRET", SECRET);
    vi.stubEnv("GEMINI_API_KEY", "google-key");
    const { POST } = await loadRoute();

    vi.stubEnv("GEMINI_MAX_OUTPUT_TOKENS", "1024");
    let fetchMock = stubFetch();
    await POST(proxyRequest({ model: "gemini-3.5-flash-lite", messages: MESSAGES }));
    expect(sentGenerationConfig(fetchMock).max_output_tokens).toBe(1024);

    vi.stubEnv("GEMINI_MAX_OUTPUT_TOKENS", "99999");
    fetchMock = stubFetch();
    await POST(proxyRequest({ model: "gemini-3.5-flash-lite", messages: MESSAGES }));
    expect(sentGenerationConfig(fetchMock).max_output_tokens).toBe(8192);

    vi.stubEnv("GEMINI_MAX_OUTPUT_TOKENS", "");
    fetchMock = stubFetch();
    await POST(proxyRequest({ model: "gemini-3.5-flash-lite", max_tokens: "abc", messages: MESSAGES }));
    expect(sentGenerationConfig(fetchMock).max_output_tokens).toBe(2048);
  });
});
