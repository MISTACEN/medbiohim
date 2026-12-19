import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * GET /api/media/[...key]: allowlist из content_collections:study:library-media
 * (без чтения файла с диска), кэш в памяти, 401 без входа, 503 при недоступности API.
 */

type RouteModule = typeof import("@/app/api/media/[...key]/route");

const COLLECTION_URL_PART = "/content-collections/study:library-media";
const ALLOWED_KEY = "library/misc/zadachi.pdf";

async function loadRoute(): Promise<RouteModule> {
  vi.resetModules();
  return import("@/app/api/media/[...key]/route");
}

function mediaRequest(key: string, init: { cookie?: string; authorization?: string } = {}) {
  const headers = new Headers({ accept: "application/json" });
  if (init.cookie) headers.set("cookie", init.cookie);
  if (init.authorization) headers.set("authorization", init.authorization);
  const url = `http://localhost:3000/api/media/${key}`;
  return new NextRequest(url, { headers });
}

function routeContext(key: string) {
  return { params: Promise.resolve({ key: key.split("/") }) };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function collectionResponse(keys: string[]) {
  return jsonResponse({
    ok: true,
    requestId: "test",
    data: {
      collection: { key: "study:library-media" },
      items: keys.map((key) => ({ key, data: { key, title: key } })),
      total: keys.length,
      truncated: false,
    },
  });
}

type FetchHandler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function stubFetch(collection: FetchHandler) {
  // H2 ревью: зашитого воркера автора больше нет — тест задаёт свой origin.
  vi.stubEnv("CLOUDFLARE_API_ORIGIN", "https://api.test.invalid/api/v1");
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/content-collections/")) return collection(url, init);
    if (url.includes("b2_authorize_account")) {
      return jsonResponse({
        authorizationToken: "b2-auth",
        apiInfo: {
          storageApi: {
            apiUrl: "https://api001.backblazeb2.com",
            bucketId: "bucket-1",
            downloadUrl: "https://f001.backblazeb2.com",
          },
        },
      });
    }
    if (url.includes("b2_get_download_authorization")) {
      return jsonResponse({ authorizationToken: "download-token" });
    }
    return jsonResponse({ ok: false }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("GET /api/media/[...key]", () => {
  it("берёт allowlist из study:library-media через воркер и отдаёт 302 для разрешённого ключа", async () => {
    vi.stubEnv("B2_KEY_ID", "key-id");
    vi.stubEnv("B2_APPLICATION_KEY", "app-key");
    vi.stubEnv("B2_BUCKET", "test-bucket");
    const fetchMock = stubFetch((url, init) => {
      expect(decodeURIComponent(url)).toContain(COLLECTION_URL_PART);
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer user-token");
      return collectionResponse([ALLOWED_KEY]);
    });

    const { GET } = await loadRoute();
    const response = await GET(mediaRequest(ALLOWED_KEY, { cookie: "mb_at=user-token" }), routeContext(ALLOWED_KEY));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://f001.backblazeb2.com/file/test-bucket/library/misc/zadachi.pdf?Authorization=download-token",
    );
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes("/content-collections/"))).toBe(true);
  });

  it("возвращает 404 для ключа вне allowlist", async () => {
    vi.stubEnv("B2_KEY_ID", "key-id");
    vi.stubEnv("B2_APPLICATION_KEY", "app-key");
    vi.stubEnv("B2_BUCKET", "test-bucket");
    stubFetch(() => collectionResponse([ALLOWED_KEY]));

    const { GET } = await loadRoute();
    const response = await GET(
      mediaRequest("library/secret/other.pdf", { authorization: "Bearer user-token" }),
      routeContext("library/secret/other.pdf"),
    );

    expect(response.status).toBe(404);
    const body = await response.json();
    expect(body.error.code).toBe("NOT_FOUND");
  });

  it("кэширует allowlist в памяти: повторный запрос не ходит в API коллекций", async () => {
    vi.stubEnv("B2_KEY_ID", "key-id");
    vi.stubEnv("B2_APPLICATION_KEY", "app-key");
    vi.stubEnv("B2_BUCKET", "test-bucket");
    let collectionCalls = 0;
    stubFetch(() => {
      collectionCalls += 1;
      return collectionResponse([ALLOWED_KEY]);
    });

    const { GET } = await loadRoute();
    const first = await GET(mediaRequest("library/not-allowed.pdf", { cookie: "mb_at=user-token" }), routeContext("library/not-allowed.pdf"));
    const second = await GET(mediaRequest("library/not-allowed.pdf", { cookie: "mb_at=user-token" }), routeContext("library/not-allowed.pdf"));

    expect(first.status).toBe(404);
    expect(second.status).toBe(404);
    expect(collectionCalls).toBe(1);
  });

  it("без токена не ходит в API и отвечает 401 UNAUTHORIZED", async () => {
    const fetchMock = stubFetch(() => collectionResponse([ALLOWED_KEY]));

    const { GET } = await loadRoute();
    const response = await GET(mediaRequest(ALLOWED_KEY), routeContext(ALLOWED_KEY));

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
    const body = await response.json();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("401 от воркера на content-collections тоже отдаёт 401, а не 503", async () => {
    vi.stubEnv("B2_KEY_ID", "key-id");
    vi.stubEnv("B2_APPLICATION_KEY", "app-key");
    vi.stubEnv("B2_BUCKET", "test-bucket");
    stubFetch(() => jsonResponse({ ok: false, error: { code: "UNAUTHORIZED", message: "expired" } }, 401));

    const { GET } = await loadRoute();
    const response = await GET(mediaRequest(ALLOWED_KEY, { cookie: "mb_at=expired-token" }), routeContext(ALLOWED_KEY));

    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("при недоступности API коллекций отвечает 503 без утечки деталей", async () => {
    vi.stubEnv("B2_KEY_ID", "key-id");
    vi.stubEnv("B2_APPLICATION_KEY", "app-key");
    vi.stubEnv("B2_BUCKET", "test-bucket");
    stubFetch(() => jsonResponse({ ok: false, error: { code: "DB_UNAVAILABLE", message: "internal db details" } }, 503));

    const { GET } = await loadRoute();
    const response = await GET(mediaRequest(ALLOWED_KEY, { cookie: "mb_at=user-token" }), routeContext(ALLOWED_KEY));

    expect(response.status).toBe(503);
    const text = await response.text();
    expect(text).not.toContain("internal db details");
    expect(JSON.parse(text).error.code).toBe("STORAGE_UNAVAILABLE");
  });
});
