import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * W58-PROXY-STREAM: Next-прокси `/api/v1/*`.
 * - обычные ответы стримятся (upstream.body) без чтения в память;
 * - transport-заголовки тела (content-length/content-encoding/transfer-encoding)
 *   из upstream не копируются;
 * - Cache-Control upstream пробрасывается только для публичного GET
 *   content-changelog, остальные ответы остаются private, no-store + vary;
 * - trainings-JSON по-прежнему перепаковывается буферным путём.
 */

type RouteModule = typeof import("@/app/api/v1/[...path]/route");

async function loadRoute(): Promise<RouteModule> {
  vi.resetModules();
  return import("@/app/api/v1/[...path]/route");
}

function proxyRequest(pathWithQuery: string, method = "GET") {
  const [path] = pathWithQuery.split("?");
  const ctx = { params: Promise.resolve({ path: path.split("/") }) };
  const req = new NextRequest(`http://localhost:3000/api/v1/${pathWithQuery}`, { method });
  return { req, ctx };
}

function stubUpstream(makeResponse: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  // CLOUDFLARE_UPSTREAM читается на этапе импорта модуля — env ставится до loadRoute().
  vi.stubEnv("CLOUDFLARE_API_ORIGIN", "https://api.test.invalid/api/v1");
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => makeResponse(String(input), init));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("W58-PROXY-STREAM: Cache-Control", () => {
  it("публичный GET content-changelog пробрасывает Cache-Control воркера", async () => {
    stubUpstream(() => new Response(JSON.stringify({ ok: true, data: { weeks: [] } }), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "cache-control": "public, max-age=60, s-maxage=300",
      },
    }));
    const route = await loadRoute();
    const { req, ctx } = proxyRequest("content-changelog?weeks=4");
    const res = await route.GET(req, ctx);

    expect(res.headers.get("cache-control")).toBe("public, max-age=60, s-maxage=300");
    expect(res.headers.get("vary")).toBeNull();
    expect(res.headers.get("x-medbiohim-proxy")).toBe("cloudflare-only");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, data: { weeks: [] } });
  });

  it("content-changelog без Cache-Control upstream остаётся некэшируемым", async () => {
    stubUpstream(() => new Response(JSON.stringify({ ok: false }), {
      status: 429,
      headers: { "content-type": "application/json" },
    }));
    const route = await loadRoute();
    const { req, ctx } = proxyRequest("content-changelog?weeks=4");
    const res = await route.GET(req, ctx);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Authorization, Cookie");
  });

  it("приватные пути не пробрасывают Cache-Control upstream", async () => {
    stubUpstream(() => new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "cache-control": "public, max-age=60, s-maxage=300",
      },
    }));
    const route = await loadRoute();

    const getCases = ["subjects", "subjects/biochem", "tests", "progress", "auth/me", "trainings/session-1"];
    for (const path of getCases) {
      const { req, ctx } = proxyRequest(path);
      const res = await route.GET(req, ctx);
      expect(res.headers.get("cache-control"), path).toBe("private, no-store");
      expect(res.headers.get("vary"), path).toBe("Authorization, Cookie");
    }

    // Не-GET на content-changelog тоже не публичный кэш.
    const post = proxyRequest("content-changelog", "POST");
    const postRes = await route.POST(post.req, post.ctx);
    expect(postRes.headers.get("cache-control")).toBe("private, no-store");
    expect(postRes.headers.get("vary")).toBe("Authorization, Cookie");
  });
});

describe("W58-PROXY-STREAM: стриминг тела", () => {
  it("обычный ответ стримится и не копирует content-length/content-encoding/transfer-encoding", async () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const upstreamStream = new ReadableStream<Uint8Array>({
      start(c) { controller = c; },
    });
    stubUpstream(() => new Response(upstreamStream, {
      status: 200,
      headers: {
        "content-type": "application/json",
        "content-encoding": "gzip",
        "content-length": "999",
        "transfer-encoding": "chunked",
        "x-mbh-catalog-ms": "12",
        "x-mbh-catalog-source": "snapshot",
      },
    }));
    const route = await loadRoute();
    const { req, ctx } = proxyRequest("subjects");

    const pending = route.GET(req, ctx);
    // Тело ещё не закрыто: буферизованный arrayBuffer() не завершил бы промис,
    // стриминговый путь отдаёт Response сразу.
    const res = await Promise.race([
      pending,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("proxy buffered the body")), 1000)),
    ]);

    expect(res.headers.get("content-type")).toBe("application/json");
    expect(res.headers.get("content-encoding")).toBeNull();
    expect(res.headers.get("content-length")).toBeNull();
    expect(res.headers.get("transfer-encoding")).toBeNull();
    expect(res.headers.get("x-mbh-catalog-ms")).toBe("12");
    expect(res.headers.get("x-mbh-catalog-source")).toBe("snapshot");

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    controller.enqueue(new TextEncoder().encode('{"ok":'));
    const first = await reader.read();
    expect(decoder.decode(first.value)).toBe('{"ok":');
    controller.enqueue(new TextEncoder().encode("true}"));
    controller.close();
    const second = await reader.read();
    expect(decoder.decode(second.value)).toBe("true}");
    expect((await reader.read()).done).toBe(true);
  });

  it("trainings-JSON всё ещё перепаковывается и вырезает ответы", async () => {
    const upstreamPayload = {
      ok: true,
      data: {
        answers: [
          {
            question_id: "q1",
            user_answer: null,
            is_skipped: false,
            options: [
              { text: "A", correct: true, explanation: "секрет" },
              { text: "B", correct: false, explanation: "секрет" },
            ],
          },
        ],
      },
    };
    stubUpstream(() => new Response(JSON.stringify(upstreamPayload), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "content-length": String(JSON.stringify(upstreamPayload).length),
      },
    }));
    const route = await loadRoute();
    const { req, ctx } = proxyRequest("trainings/session-1");
    const res = await route.GET(req, ctx);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Authorization, Cookie");
    expect(res.headers.get("content-length")).toBeNull();
    const body = await res.json();
    expect(body.data.answers[0].options).toEqual([{ text: "A" }, { text: "B" }]);
    expect(JSON.stringify(body)).not.toContain("correct");
    expect(JSON.stringify(body)).not.toContain("explanation");
  });
});
