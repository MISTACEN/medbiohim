import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * BL-6: `POST /api/auth/refresh` без куки mb_rt.
 *
 * Раньше маршрут отвечал 422 MISSING_COOKIE, а клиент завершает сессию и шлёт
 * SESSION_EXPIRED_EVENT (→ редирект на /login?next=…) только на 401. Вернувшийся
 * пользователь с потерянной mb_rt видел «Сначала войдите» вместо формы входа
 * (docs/BETA-BLOCKERS-2026-12-07.md, B-250 п.5).
 *
 * Новый контракт: нет куки — 401 INVALID_REFRESH + очистка кук; кука есть, но
 * значение невалидно — 422 INVALID_COOKIE.
 */

type RouteModule = typeof import("@/app/api/auth/refresh/route");

async function loadRoute(): Promise<RouteModule> {
  vi.resetModules();
  return import("@/app/api/auth/refresh/route");
}

function refreshRequest(cookie?: string, headersInit: Record<string, string> = {}): NextRequest {
  const headers = new Headers({ accept: "application/json", ...headersInit });
  if (cookie) headers.set("cookie", cookie);
  return new NextRequest("http://localhost:3000/api/auth/refresh", { method: "POST", headers });
}

function cookieHeaders(res: Response): string[] {
  const withGetSetCookie = res.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof withGetSetCookie.getSetCookie === "function") return withGetSetCookie.getSetCookie();
  const single = res.headers.get("set-cookie");
  return single ? [single] : [];
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("BL-6: POST /api/auth/refresh без куки mb_rt", () => {
  it("без cookie отвечает 401 INVALID_REFRESH, а не 422, и очищает куки", async () => {
    const { POST } = await loadRoute();

    const res = await POST(refreshRequest());

    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { ok: boolean; error?: { code?: string } };
    expect(body.ok).toBe(false);
    expect(body.error?.code).toBe("INVALID_REFRESH");
    const cookies = cookieHeaders(res).join("\n");
    expect(cookies).toContain("mb_at=;");
    expect(cookies).toContain("mb_rt=;");
    expect(cookies).toMatch(/Max-Age=0/i);
  });

  it("на 401 без куки не ходит в Supabase (сеть не трогается)", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { POST } = await loadRoute();

    await POST(refreshRequest());

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("пустая кука mb_rt= тоже считается отсутствием сессии — 401", async () => {
    const { POST } = await loadRoute();

    const res = await POST(refreshRequest("mb_rt="));

    expect(res.status).toBe(401);
    const body = (await res.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe("INVALID_REFRESH");
  });

  it("кука есть, но значение невалидно (длиннее 4096) — 422 INVALID_COOKIE", async () => {
    const { POST } = await loadRoute();

    const res = await POST(refreshRequest(`mb_rt=${"a".repeat(4097)}`));

    expect(res.status).toBe(422);
    const body = (await res.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe("INVALID_COOKIE");
  });

  it("чужой Origin по-прежнему отклоняется CSRF-проверкой (403) до чтения куки", async () => {
    const { POST } = await loadRoute();

    const res = await POST(refreshRequest(undefined, { origin: "https://evil.example" }));

    expect(res.status).toBe(403);
    const body = (await res.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe("CSRF_REJECTED");
  });
});

describe("BL-6: POST /api/auth/refresh с валидной кукой", () => {
  it("ротирует обе куки и отдаёт access_token в теле 200", async () => {
    vi.stubEnv("SUPABASE_URL", "https://auth.example.test");
    vi.stubEnv("SUPABASE_ANON_KEY", "anon-test-key");
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ access_token: "new-access", refresh_token: "new-refresh", expires_in: 3600 }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { POST } = await loadRoute();

    const res = await POST(refreshRequest("mb_rt=old-refresh"));

    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; access_token?: string };
    expect(body).toEqual({ ok: true, access_token: "new-access" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toContain("/auth/v1/token");
    expect(JSON.parse(String(init.body))).toEqual({ refresh_token: "old-refresh" });
    const cookies = cookieHeaders(res).join("\n");
    expect(cookies).toContain("mb_at=new-access");
    expect(cookies).toContain("mb_rt=new-refresh");
  });

  it("отвергнутый Supabase refresh-токен — 401 INVALID_REFRESH с очисткой кук", async () => {
    vi.stubEnv("SUPABASE_URL", "https://auth.example.test");
    vi.stubEnv("SUPABASE_ANON_KEY", "anon-test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })),
    );
    const { POST } = await loadRoute();

    const res = await POST(refreshRequest("mb_rt=revoked-refresh"));

    expect(res.status).toBe(401);
    const body = (await res.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe("INVALID_REFRESH");
    const cookies = cookieHeaders(res).join("\n");
    expect(cookies).toContain("mb_at=;");
    expect(cookies).toContain("mb_rt=;");
  });
});
