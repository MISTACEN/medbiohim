import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// api.ts импортирует сессию из "@/lib/auth/session"; в тестах api()/кэша
// подменяем её, чтобы проверять именно поведение клиента, а не refresh.
const session = vi.hoisted(() => ({
  accessToken: null as string | null,
  scope: "user-1" as string | null,
  refresh: vi.fn<() => Promise<string | null>>(),
  setTokens: vi.fn(),
  clearTokens: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getAccessToken: () => session.accessToken,
  currentUserScope: () => session.scope,
  hasAccessToken: () => Boolean(session.accessToken),
  hasRefreshToken: () => true,
  refreshAccessToken: session.refresh,
  refreshSessionResult: vi.fn(),
  registerUserScopeReset: vi.fn(),
  setSessionTokens: session.setTokens,
  clearSessionTokens: session.clearTokens,
}));

import { api, apiCached, clearRequestCoalesceCache, finishAttempt, getRetest, invalidateApiCache, listSubjects, startRetest } from "@/lib/api";
import { cacheableGetPrefixes } from "@/lib/endpoints";

type FakeResponse = {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
};

function fakeResponse(
  body: string,
  status = 200,
  headers: Record<string, string> = {}
): FakeResponse {
  const normalized = new Map(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value])
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => normalized.get(name.toLowerCase()) ?? null },
    text: async () => body,
  };
}

function jsonResponse(payload: unknown, status = 200, headers: Record<string, string> = {}) {
  return fakeResponse(JSON.stringify(payload), status, {
    "content-type": "application/json",
    ...headers,
  });
}

function success<T>(data: T, requestId = "r-1"): FakeResponse {
  return jsonResponse({ ok: true, data, requestId });
}

function failure(code: string, requestId = "r-err", status = 500, message = ""): FakeResponse {
  return jsonResponse({ ok: false, error: { code, message }, requestId }, status);
}

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  session.accessToken = null;
  session.scope = "user-1";
  session.refresh.mockReset();
  sessionStorage.clear();
  localStorage.clear();
  invalidateApiCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("api(): успешные ответы", () => {
  it("разбирает JSON-конверт и сохраняет requestId", async () => {
    fetchMock.mockResolvedValue(success({ items: [1, 2] }, "req-1"));

    const result = await api<{ items: number[] }>("/subjects");

    expect(result).toEqual({ ok: true, data: { items: [1, 2] }, requestId: "req-1" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("ходит на same-origin /api/v1, добавляет слеш и no-store", async () => {
    fetchMock.mockResolvedValue(success({}));

    await api("subjects");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/subjects");
    expect(init.cache).toBe("no-store");
    expect(init.headers).toMatchObject({ Accept: "application/json" });
  });

  it("подставляет Bearer-токен, если он есть", async () => {
    session.accessToken = "access-42";
    fetchMock.mockResolvedValue(success({}));

    await api("/auth/me");

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer access-42");
  });
});

describe("api(): ошибки API", () => {
  it("503 backend_starting с retry_after — это холодный старт, а не отказ", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: "backend_starting", message: "Приложение не ответило", retry_after: 2 }, 503)
    );

    const result = await api("/auth/login", { method: "POST", body: "{}" });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("BACKEND_STARTING");
      expect((result.error as { retryAfter?: number }).retryAfter).toBe(2);
      expect(result.error.message).toContain("просыпается");
    }
  });

  it("204 без тела превращает в BAD_RESPONSE с русским текстом и requestId из заголовка", async () => {
    fetchMock.mockResolvedValue(
      fakeResponse("", 204, { "x-request-id": "req-204" })
    );

    const result = await api("/tests/1/start", { method: "POST", body: "{}" });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("BAD_RESPONSE");
      expect(result.error.message).toContain("неожиданный ответ");
      expect(result.requestId).toBe("req-204");
    }
  });

  it("JSON-конверт ошибки отдаётся как есть (POST без повторов)", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          ok: false,
          error: { code: "VALIDATION", message: "Проверьте заполненные поля." },
          requestId: "req-9",
        },
        400
      )
    );

    const result = await api("/homeworks", { method: "POST", body: "{}" });

    expect(result).toEqual({
      ok: false,
      error: { code: "VALIDATION", message: "Проверьте заполненные поля." },
      requestId: "req-9",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("GET с временной ошибкой повторяется один раз", async () => {
    fetchMock.mockImplementation(async () => failure("DB_UNAVAILABLE", "req-retry", 503));

    const result = await api("/subjects");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("DB_UNAVAILABLE");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("GET с 404 не повторяется", async () => {
    fetchMock.mockImplementation(async () => failure("NOT_FOUND", "req-404", 404));

    await api("/subjects/missing");

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("сетевой сбой POST не повторяется и даёт NETWORK", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    const result = await api("/homeworks", { method: "POST", body: "{}" });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("NETWORK");
      expect(result.error.message).toBe(
        "Нет связи с сервером. Проверьте интернет и попробуйте снова."
      );
      expect(result.requestId).toBe("client");
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("сетевой сбой GET повторяется — один сбой не должен ронять страницу", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    const result = await api("/subjects");

    expect(result.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("api(): отмена через AbortSignal", () => {
  it("передаёт отменённый сигнал в fetch и не бросает исключение наружу", async () => {
    const controller = new AbortController();
    controller.abort();
    fetchMock.mockImplementation(
      async (_url: string, init: RequestInit) =>
        (init.signal as AbortSignal).aborted
          ? Promise.reject(new DOMException("Aborted", "AbortError"))
          : success({})
    );

    const result = await api("/homeworks", { method: "POST", body: "{}", signal: controller.signal });

    expect(result.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.signal as AbortSignal).aborted).toBe(true);
  });

  it("отмена в полёте отклоняет запрос и не оставляет зависший промис", async () => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          const signal = init.signal as AbortSignal;
          signal.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true }
          );
        })
    );

    const controller = new AbortController();
    const pending = api("/homeworks", { method: "POST", body: "{}", signal: controller.signal });
    controller.abort();
    const result = await pending;

    expect(result.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("отменённый GET не повторяется и не маскируется под сетевой сбой", async () => {
    // Регрессия: раньше AbortError превращался в NETWORK, NETWORK считался
    // временным — и отменённый запрос уходил в сеть второй раз, а страница
    // показывала «Нет связи с сервером».
    const controller = new AbortController();
    controller.abort();
    fetchMock.mockImplementation(
      async (_url: string, init: RequestInit) =>
        (init.signal as AbortSignal).aborted
          ? Promise.reject(new DOMException("Aborted", "AbortError"))
          : success({})
    );

    const result = await api("/homeworks", { signal: controller.signal });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("unreachable");
    expect(result.error.code).toBe("ABORTED");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("отмена GET в полёте не порождает повторный запрос", async () => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          const signal = init.signal as AbortSignal;
          signal.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true }
          );
        })
    );

    const controller = new AbortController();
    const pending = api("/subjects", { signal: controller.signal });
    controller.abort();
    const result = await pending;

    if (result.ok) throw new Error("unreachable");
    expect(result.error.code).toBe("ABORTED");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("api(): события загрузки", () => {
  it("диспатчит mbh:api-start и mbh:api-end даже при ошибке", async () => {
    const start = vi.fn();
    const end = vi.fn();
    window.addEventListener("mbh:api-start", start);
    window.addEventListener("mbh:api-end", end);
    fetchMock.mockResolvedValue(failure("VALIDATION", "r", 400));

    try {
      await api("/homeworks", { method: "POST", body: "{}" });
    } finally {
      window.removeEventListener("mbh:api-start", start);
      window.removeEventListener("mbh:api-end", end);
    }

    expect(start).toHaveBeenCalledTimes(1);
    expect(end).toHaveBeenCalledTimes(1);
  });
});

describe("apiCached(): кэш", () => {
  it("второй вызов в пределах TTL не ходит в сеть", async () => {
    fetchMock.mockResolvedValue(success({ items: ["a"] }, "req-cache"));

    const first = await apiCached<{ items: string[] }>("/subjects");
    const second = await apiCached<{ items: string[] }>("/subjects");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
    expect(second).toMatchObject({ ok: true, requestId: "req-cache" });
  });

  it("разные query-ключи кэшируются раздельно", async () => {
    fetchMock
      .mockResolvedValueOnce(success({ items: ["1"] }, "req-course-1"))
      .mockResolvedValueOnce(success({ items: ["2"] }, "req-course-2"));

    const first = await apiCached("/subjects?course=1");
    const second = await apiCached("/subjects?course=2");
    const firstAgain = await apiCached("/subjects?course=1");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(firstAgain).toEqual(first);
    expect(second).not.toEqual(first);
  });

  it("некэшируемый путь (/dashboard) всегда идёт в сеть", async () => {
    fetchMock.mockResolvedValue(success({}));

    await apiCached("/dashboard");
    // Окно склейки одинаковых GET (1 c) живёт в транспорте: это не кэш ответа,
    // а защита от двух запросов одной страницы. Для проверки кэша apiCached
    // моделируем следующий заход — окно снимаем.
    clearRequestCoalesceCache();
    await apiCached("/dashboard");

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("без области пользователя кэш отключается", async () => {
    session.scope = null;
    fetchMock.mockResolvedValue(success({}));

    await apiCached("/subjects");
    clearRequestCoalesceCache();
    await apiCached("/subjects");

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("кэш разделён по пользователю: смена аккаунта не отдаёт чужие данные", async () => {
    fetchMock
      .mockResolvedValueOnce(success({ items: ["user-1"] }, "req-u1"))
      .mockResolvedValueOnce(success({ items: ["user-2"] }, "req-u2"));

    const first = await apiCached("/subjects");
    session.scope = "user-2";
    const second = await apiCached("/subjects");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(first).not.toEqual(second);
  });

  it("invalidateApiCache(prefix) сбрасывает только совпавшие пути", async () => {
    fetchMock.mockResolvedValue(success({}));

    await apiCached("/subjects");
    await apiCached("/tests");
    invalidateApiCache("/subjects");
    await apiCached("/subjects");
    await apiCached("/tests");

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("при временной ошибке отдаёт последний успешный ответ с флагом stale", async () => {
    fetchMock.mockResolvedValueOnce(success({ items: ["cached"] }, "req-cached"));
    await apiCached("/subjects");

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 61_000);
    fetchMock.mockImplementation(async () => failure("DB_UNAVAILABLE", "req-down", 503));

    const result = await apiCached<{ items: string[] }>("/subjects");

    expect(result).toMatchObject({
      ok: true,
      stale: true,
      data: { items: ["cached"] },
      requestId: "req-cached",
    });
  });

  it("без успешного кэша ошибка возвращается как есть", async () => {
    fetchMock.mockImplementation(async () => failure("DB_UNAVAILABLE", "req-down", 503));

    const result = await apiCached("/subjects");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("DB_UNAVAILABLE");
  });

  it("/progress в cacheableGetPrefixes: /progress/summary кэшируется в рамках user scope", async () => {
    expect(cacheableGetPrefixes).toContain("/progress");
    fetchMock.mockResolvedValue(success({ accuracy: 80 }, "req-progress"));

    const first = await apiCached<{ accuracy: number }>("/progress/summary");
    clearRequestCoalesceCache();
    const second = await apiCached<{ accuracy: number }>("/progress/summary");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
  });

  it("успешное завершение попытки сбрасывает кэш прогресса", async () => {
    fetchMock.mockResolvedValue(success({ accuracy: 80 }, "req-progress"));

    await apiCached("/progress/summary");
    fetchMock.mockResolvedValue(success({ finished: true }, "req-finish"));
    await finishAttempt("attempt-1");
    fetchMock.mockResolvedValue(success({ accuracy: 95 }, "req-progress-2"));
    const after = await apiCached<{ accuracy: number }>("/progress/summary");

    expect(after).toMatchObject({ ok: true, data: { accuracy: 95 } });
  });
});

describe("listSubjects(): фильтрация границы API", () => {  it("выбрасывает битые карточки предметов из ответа", async () => {
    fetchMock.mockResolvedValue(
      success({
        items: [
          { id: "s1", name: "Гистология" },
          { id: "broken" },
          null,
          { id: "s2", name: "Химия" },
        ],
      })
    );

    const result = await listSubjects();

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.items).toEqual([
        { id: "s1", name: "Гистология" },
        { id: "s2", name: "Химия" },
      ]);
    }
  });
});

describe("api(): склейка одинаковых GET (B-179/B-203)", () => {
  it("два одновременных одинаковых GET дают один сетевой запрос", async () => {
    let release: (value: unknown) => void = () => {};
    fetchMock.mockImplementation(
      () => new Promise((resolve) => { release = resolve; })
    );

    const first = api<{ items: number[] }>("/subjects-catalog");
    const second = api<{ items: number[] }>("/subjects-catalog");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    release(success({ items: [1] }, "req-shared"));
    const [a, b] = await Promise.all([first, second]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
    expect(b).toMatchObject({ ok: true, requestId: "req-shared" });
  });

  it("разные query-ключи не склеиваются", async () => {
    fetchMock.mockResolvedValue(success({ items: [] }));

    await Promise.all([api("/subjects?course=2"), api("/subjects?course=3")]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("запись снимает окно склейки: после POST тот же GET идёт в сеть", async () => {
    fetchMock.mockResolvedValue(success({ items: [] }));

    await api("/my/assignments");
    await api("/my/assignments", { method: "POST", body: "{}" });
    await api("/my/assignments");

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("отмена одного участника не отнимает ответ у второго", async () => {
    const controller = new AbortController();
    let release: (value: unknown) => void = () => {};
    let fetchStarted = false;
    fetchMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          fetchStarted = true;
          release = resolve;
        })
    );

    const aborted = api("/progress", { signal: controller.signal });
    const survivor = api("/progress");
    controller.abort();

    // У-395/A-21: отмена считается по подписчикам. Ушедший участник получает
    // ABORTED, общий запрос остаётся живым, а второй участник не запускает
    // второй fetch — он ждёт тот же ответ.
    const abortedResult = await aborted;
    if (abortedResult.ok) throw new Error("unreachable");
    expect(abortedResult.error.code).toBe("ABORTED");

    for (let i = 0; i < 10 && !fetchStarted; i += 1) await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    release(success({ items: [] }));
    const survivorResult = await survivor;
    expect(survivorResult.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("B-129: 403 без английских строк платформы", () => {
  // Vercel Security Checkpoint отдаёт 403 вообще без конверта API:
  // {"error":"challenge"} (JSON) или просто текст `challenge` (HTML/plain).
  // Раньше такая строка доезжала до баннера ошибки как есть.
  const assertFriendly = (message: string) => {
    expect(message).toMatch(/Нет доступа/);
    expect(message).not.toMatch(/[A-Za-z]/);
  };

  it('JSON-обёртка платформы {"error":"challenge"} переводится на русский', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: "challenge" }, 403));

    const result = await api("/practice/questions");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("FORBIDDEN");
      assertFriendly(result.error.message);
    }
  });

  it("текстовый 403 `challenge` не проходит в UI", async () => {
    fetchMock.mockResolvedValue(
      fakeResponse("challenge", 403, { "content-type": "text/plain" })
    );

    const result = await api("/practice/questions");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("FORBIDDEN");
      assertFriendly(result.error.message);
    }
  });

  it("машинное message в обычном конверте заменяется словарём", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { ok: false, error: { code: "FORBIDDEN", message: "challenge" }, requestId: "req-403" },
        403
      )
    );

    const result = await api("/tickets/banks");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.requestId).toBe("req-403");
      assertFriendly(result.error.message);
    }
  });

  it("осмысленное русское message сервера остаётся как есть", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { ok: false, error: { code: "FORBIDDEN", message: "Раздел закрыт для вашей группы." }, requestId: "r" },
        403
      )
    );

    const result = await api("/tickets/banks");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toBe("Раздел закрыт для вашей группы.");
  });
});
