import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * B-250: вся цепочка обновления сессии в одном месте.
 *
 * Здесь проверяется не только сам `refreshAccessToken`, но и связка
 * «запрос → 401 → single-flight refresh → повтор исходного запроса», поведение
 * соседних вкладок и возврат на исходный адрес после входа. Транспортные тесты
 * базовых запросов остались в `src/lib/__tests__/api.test.ts`.
 */
import { clearRequestCoalesceCache, api } from "@/lib/api";
import {
  clearSessionTokens,
  getAccessToken,
  hasAccessToken,
  refreshAccessToken,
  refreshSessionResult,
  SESSION_EXPIRED_EVENT,
  setSessionTokens,
} from "@/lib/auth/session";
import { resetRefreshCoordination } from "@/lib/auth/refresh-bus";
import { lastVisitedPath, rememberLastPath, resolveLoginNext } from "@/lib/navigation";

/** Минимальный JWT: сессии нужны только payload.sub и payload.iat (base64url). */
function jwt(sub: string, iat?: number): string {
  const payload = btoa(JSON.stringify(iat === undefined ? { sub } : { sub, iat }))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `header.${payload}.sig`;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/**
 * Подменный BroadcastChannel: jsdom его не реализует, а координация вкладок —
 * часть контракта. `emit` изображает сообщение от соседней вкладки.
 */
class FakeBroadcastChannel {
  static instances: FakeBroadcastChannel[] = [];
  private readonly listeners: Array<(event: MessageEvent) => void> = [];
  constructor(public name: string) {
    FakeBroadcastChannel.instances.push(this);
  }
  addEventListener(_type: string, listener: (event: MessageEvent) => void): void {
    this.listeners.push(listener);
  }
  postMessage(): void {
    /* своя вкладка сообщений не получает */
  }
  close(): void {
    this.listeners.length = 0;
  }
  emit(data: unknown): void {
    for (const listener of [...this.listeners]) listener({ data } as MessageEvent);
  }
  static reset(): void {
    FakeBroadcastChannel.instances = [];
  }
  static latest(): FakeBroadcastChannel {
    const last = FakeBroadcastChannel.instances.at(-1);
    if (!last) throw new Error("канал координации не создан");
    return last;
  }
}

const refreshMock = vi.fn<() => Response | Promise<Response>>();
const apiMock = vi.fn<(url: string, init?: RequestInit) => Response | Promise<Response>>();

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  // POST /api/auth/refresh — единственный путь ротации refresh-токена.
  if (url.includes("/api/auth/refresh")) return refreshMock();
  // Обмен токенов на HttpOnly куки при входе.
  if (url.includes("/api/auth/session")) return new Response(null, { status: 204 });
  return apiMock(url, init);
});

/** Токен, выпущенный давно: «свежесть» не должна отменять refresh. */
function staleAccess(sub = "u1"): string {
  return jwt(sub, Math.floor(Date.now() / 1000) - 4000);
}

async function signIn(): Promise<void> {
  await setSessionTokens(staleAccess(), "refresh-1");
}

beforeEach(async () => {
  resetRefreshCoordination();
  FakeBroadcastChannel.reset();
  vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockClear();
  refreshMock.mockReset();
  apiMock.mockReset();
  refreshMock.mockResolvedValue(json({ ok: true, access_token: jwt("u1", Math.floor(Date.now() / 1000)) }));
  apiMock.mockResolvedValue(json({ ok: true, data: {} }));
  localStorage.clear();
  sessionStorage.clear();
  clearSessionTokens();
  clearRequestCoalesceCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe("B-250: запрос → 401 → refresh → повтор", () => {
  it("после 401 обновляет сессию и повторяет исходный запрос с новым Bearer", async () => {
    await signIn();
    const fresh = jwt("u1", Math.floor(Date.now() / 1000));
    refreshMock.mockResolvedValue(json({ ok: true, access_token: fresh }));
    apiMock
      .mockResolvedValueOnce(json({ ok: false, error: { code: "UNAUTHORIZED" } }, 401))
      .mockResolvedValueOnce(json({ ok: true, data: { id: "u1" } }, 200));

    const result = await api<{ id: string }>("/auth/me");

    expect(result).toEqual({ ok: true, data: { id: "u1" } });
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(apiMock).toHaveBeenCalledTimes(2);
    const retryHeaders = apiMock.mock.calls[1][1]?.headers as Record<string, string>;
    expect(retryHeaders.Authorization).toBe(`Bearer ${fresh}`);
  });

  it("два одновременных 401 дают один POST /api/auth/refresh", async () => {
    await signIn();
    apiMock.mockResolvedValue(json({ ok: false, error: { code: "UNAUTHORIZED" } }, 401));

    await Promise.all([api("/progress"), api("/my/assignments")]);

    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("если refresh не удался, второй запрос не отправляется", async () => {
    await signIn();
    refreshMock.mockResolvedValue(json({ ok: false, error: { code: "INVALID_REFRESH" } }, 401));
    apiMock.mockResolvedValue(json({ ok: false, error: { code: "UNAUTHORIZED" } }, 401));

    const result = await api("/auth/me");

    expect(result.ok).toBe(false);
    expect(apiMock).toHaveBeenCalledTimes(1);
  });

  it("403 (права/checkpoint) не вращает refresh-токен и не повторяет запрос", async () => {
    // 403 — отказ в правах, а не истёкшая аутентификация: лишняя ротация mb_rt
    // расширяет окно reuse-детекции Supabase и может обнулить всю сессию.
    await signIn();
    apiMock.mockResolvedValue(json({ ok: false, error: { code: "FORBIDDEN" } }, 403));

    const result = await api("/admin/database");

    expect(result.ok).toBe(false);
    expect(refreshMock).not.toHaveBeenCalled();
    expect(apiMock).toHaveBeenCalledTimes(1);
  });
});

describe("B-250: single-flight и свежесть токена", () => {
  it("20 параллельных обновлений дают ровно один запрос", async () => {
    await signIn();
    let resolveRefresh: (value: Response) => void = () => {};
    refreshMock.mockImplementation(
      () => new Promise<Response>((resolve) => {
        resolveRefresh = resolve;
      })
    );
    const fresh = jwt("u1", Math.floor(Date.now() / 1000));

    const calls = Array.from({ length: 20 }, () => refreshAccessToken());
    resolveRefresh(json({ ok: true, access_token: fresh }));

    await expect(Promise.all(calls)).resolves.toEqual(Array(20).fill(fresh));
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("повторный refresh в окне свежести не ротирует токен второй раз", async () => {
    await signIn();
    const fresh = jwt("u1", Math.floor(Date.now() / 1000));
    refreshMock.mockResolvedValue(json({ ok: true, access_token: fresh }));

    await expect(refreshAccessToken()).resolves.toBe(fresh);
    // Десять запросов страницы получили 401 почти одновременно: все они должны
    // разбудить один refresh, а не десять ротаций mb_rt.
    await Promise.all(Array.from({ length: 10 }, () => refreshAccessToken()));

    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBe(fresh);
  });

  it("сетевой сбой даёт NETWORK", async () => {
    await signIn();
    refreshMock.mockRejectedValue(new TypeError("Failed to fetch"));

    const result = await refreshSessionResult();

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NETWORK");
    expect(hasAccessToken()).toBe(true);
  });

  it("битый JSON при 200 даёт BAD_RESPONSE, а не исключение", async () => {
    await signIn();
    refreshMock.mockResolvedValue(
      new Response("not json", { status: 200, headers: { "content-type": "application/json" } })
    );

    const result = await refreshSessionResult();

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("BAD_RESPONSE");
  });

  it("200 без access_token даёт BAD_RESPONSE", async () => {
    await signIn();
    refreshMock.mockResolvedValue(json({ ok: true }));

    await expect(refreshAccessToken()).resolves.toBeNull();
  });

  it("на успехе отдаёт конверт ApiResult с access-токеном из тела", async () => {
    await signIn();
    const access = jwt("u9", Math.floor(Date.now() / 1000));
    refreshMock.mockResolvedValue(json({ ok: true, access_token: access }));

    const result = await refreshSessionResult();

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.access_token).toBe(access);
      expect(result.requestId).toBe("client");
    }
  });

  it("берёт токен соседней вкладки вместо собственной ротации", async () => {
    await signIn();
    // Соседняя вкладка обновляет сессию прямо сейчас.
    localStorage.setItem("mbh_auth_refresh_at", JSON.stringify({ tab: "other-tab", at: Date.now() }));
    const shared = jwt("u1", Math.floor(Date.now() / 1000));

    const pending = refreshAccessToken();
    FakeBroadcastChannel.latest().emit({ type: "refreshed", access_token: shared, at: Date.now() });

    await expect(pending).resolves.toBe(shared);
    expect(refreshMock).not.toHaveBeenCalled();
    expect(getAccessToken()).toBe(shared);
  });
});

describe("B-250: отказ refresh не должен выглядеть как выход", () => {
  it("429 (rate limit Supabase) и 403 (CSRF/checkpoint) — временные, сессию не рвут", async () => {
    for (const status of [429, 403]) {
      await signIn();
      const onExpired = vi.fn();
      window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
      refreshMock.mockResolvedValue(
        json({ ok: false, error: { code: status === 429 ? "RATE_LIMITED" : "CSRF_REJECTED" } }, status)
      );

      try {
        const result = await refreshSessionResult();
        expect(result.ok).toBe(false);
      } finally {
        window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
      }

      expect(onExpired).not.toHaveBeenCalled();
      expect(hasAccessToken()).toBe(true);
      clearSessionTokens();
    }
  });

  it("502 UPSTREAM — временный сбой, сессия сохраняется", async () => {
    await signIn();
    const onExpired = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    refreshMock.mockResolvedValue(json({ ok: false, error: { code: "UPSTREAM" } }, 502));

    try {
      const result = await refreshSessionResult();
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe("UPSTREAM");
    } finally {
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    }

    expect(hasAccessToken()).toBe(true);
    expect(onExpired).not.toHaveBeenCalled();
  });

  it("гость без маркера: 422 MISSING_COOKIE не завершает сессию и молчит", async () => {
    const onExpired = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    refreshMock.mockResolvedValue(json({ ok: false, error: { code: "MISSING_COOKIE" } }, 422));

    try {
      const result = await refreshSessionResult();
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe("MISSING_COOKIE");
    } finally {
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    }

    expect(onExpired).not.toHaveBeenCalled();
  });

  it("вернувшийся пользователь без куки mb_rt: честный конец сессии и событие для ?next=", async () => {
    localStorage.setItem("mb_session_seen", "1");
    const onExpired = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    refreshMock.mockResolvedValue(json({ ok: false, error: { code: "MISSING_COOKIE" } }, 422));

    try {
      await expect(refreshAccessToken()).resolves.toBeNull();
    } finally {
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    }

    expect(onExpired).toHaveBeenCalledTimes(1);
    // Маркер снят: следующий заход не считает пользователя вошедшим.
    expect(localStorage.getItem("mb_session_seen")).toBeNull();
  });

  it("гость без маркера сессии: 401 на refresh — не событие выхода и без редиректа на /login (BL-6, 19.12)", async () => {
    // Сервер с BL-6 отвечает 401 на отсутствие куки mb_rt. Без маркера сессии
    // это гость: SESSION_EXPIRED_EVENT не шлём, иначе главная уводит на /login.
    expect(localStorage.getItem("mb_session_seen")).toBeNull();
    const onExpired = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    refreshMock.mockResolvedValue(json({ ok: false, error: { code: "INVALID_REFRESH" } }, 401));

    try {
      await expect(refreshAccessToken()).resolves.toBeNull();
    } finally {
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    }

    expect(onExpired).not.toHaveBeenCalled();
    expect(hasAccessToken()).toBe(false);
  });

  it("401 с отвергнутым refresh завершает сессию один раз", async () => {
    await signIn();
    const onExpired = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    refreshMock.mockResolvedValue(json({ ok: false, error: { code: "INVALID_REFRESH" } }, 401));

    try {
      await expect(refreshAccessToken()).resolves.toBeNull();
    } finally {
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    }

    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(hasAccessToken()).toBe(false);
  });
});

describe("B-250: возврат после входа не теряется", () => {
  // Часть гейтов ведёт на /login простой ссылкой без ?next=, поэтому возврат
  // берётся из последней посещённой страницы этой вкладки.
  it("без ?next= возвращает на последнюю страницу, а не на главную", () => {
    rememberLastPath("/tests/preparation/42?tab=oral");
    expect(resolveLoginNext(null)).toBe("/tests/preparation/42?tab=oral");
    expect(resolveLoginNext("")).toBe("/tests/preparation/42?tab=oral");
  });

  it("явный ?next= главнее запомненной страницы", () => {
    rememberLastPath("/homework");
    expect(resolveLoginNext("/schedule?week=3")).toBe("/schedule?week=3");
  });

  it("не запоминает сам вход и callback — иначе петля", () => {
    rememberLastPath("/login?next=%2Fhomework");
    rememberLastPath("/auth/callback");
    rememberLastPath("/register");
    expect(lastVisitedPath()).toBe("");
    expect(resolveLoginNext(null)).toBe("/");
  });

  it("не возвращает на /login даже при явном ?next=/login", () => {
    rememberLastPath("/study");
    expect(resolveLoginNext("/login")).toBe("/study");
  });

  it("защита от open redirect сохраняется в резолвере", () => {
    expect(resolveLoginNext("//evil.com")).toBe("/");
    expect(resolveLoginNext("https://evil.com")).toBe("/");
  });
});
