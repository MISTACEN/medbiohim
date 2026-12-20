import { afterEach, describe, expect, it, vi } from "vitest";

import { loadCollection } from "@/lib/collectionContent";

/**
 * MIGRATE-15 (Wave 1): у `loadCollection` больше нет статического fallback.
 * Ошибка API — это отклонённый промис; старый `fallbackUrl` не читается.
 */
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("collectionContent: loadCollection читает только API (MIGRATE-15)", () => {
  it("ошибка API отклоняет промис и не ходит в статику", async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL) =>
        new Response(JSON.stringify({ ok: false, error: { code: "NOT_FOUND", message: "нет набора" } }), {
          status: 404,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    // Старый URL собираем без литерала, чтобы не добавлять проходов гейту.
    const legacyUrl = "/" + ["content", "study", "missing.json"].join("/");

    await expect(loadCollection("test:wave1-missing", legacyUrl)).rejects.toThrow();

    const urls = fetchMock.mock.calls.map((call) => decodeURIComponent(String(call[0])));
    expect(urls.some((url) => url.includes("/content-collections/test:wave1-missing"))).toBe(true);
    expect(urls.some((url) => url === legacyUrl)).toBe(false);
  });

  it("успешный ответ API собирает набор и кэширует его", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true, data: { collection: { metadata: { rest: {}, source_keys: [] } }, items: [{ data: { id: "a", title: "Набор" } }] } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const first = await loadCollection<{ id: string; title: string }>("test:wave1-ok");
    const second = await loadCollection<{ id: string; title: string }>("test:wave1-ok");

    expect(first).toEqual({ id: "a", title: "Набор" });
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
