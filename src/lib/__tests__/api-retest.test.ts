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

import { apiCached, clearRequestCoalesceCache, finishAttempt, getRetest, invalidateApiCache, startRetest } from "@/lib/api";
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

describe("проверочный прогон: клиентские вызовы", () => {
  const attempt = "11111111-1111-4111-8111-111111111111";

  it("getRetest просит /tests/retest?attempt=… и сохраняет до/после", async () => {
    fetchMock.mockResolvedValue(
      success({
        subject: "Биохимия",
        test: { id: "test-1", title: "Биохимия: итоговый" },
        before: { correct: 3, total: 12 },
        after: { correct: 11, total: 12 },
        retest: {
          attempt_id: "retest-1",
          status: "submitted",
          score: 8,
          max_score: 9,
          percent: 88.89,
          answered: 9,
          fixed: 8,
          still_wrong: 1,
        },
        questions: [
          {
            id: "q4",
            number: 4,
            text: "Четвёртый",
            options: [{ key: "Б", label: "Второй", correct: true }],
            answer: "Второй",
          },
        ],
      })
    );

    const result = await getRetest(attempt);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`/api/v1/tests/retest?attempt=${attempt}`);
    expect(init.method ?? "GET").toBe("GET");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.before).toEqual({ correct: 3, total: 12 });
      expect(result.data.after).toEqual({ correct: 11, total: 12 });
      expect(result.data.questions[0].number).toBe(4);
      expect(result.data.retest?.still_wrong).toBe(1);
    }
  });

  it("getRetest без повтора отдаёт after=null и пустой список без ошибок", async () => {
    fetchMock.mockResolvedValue(
      success({
        subject: "Химия",
        test: { id: "test-2", title: "Химия" },
        before: { correct: 12, total: 12 },
        after: null,
        retest: null,
        questions: [],
      })
    );

    const result = await getRetest(attempt);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.after).toBeNull();
      expect(result.data.retest).toBeNull();
      expect(result.data.questions).toEqual([]);
    }
  });

  it("startRetest отправляет POST с attempt_id и возвращает созданную попытку", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          ok: true,
          data: {
            subject: "Биохимия",
            test: { id: "test-1", title: "Биохимия: итоговый" },
            before: { correct: 3, total: 12 },
            after: null,
            retest: { attempt_id: "new-attempt", status: "in_progress" },
            questions: [],
            attempt: { id: "new-attempt", status: "in_progress" },
          },
          requestId: "r-start",
        },
        201
      )
    );

    const result = await startRetest(attempt);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/tests/retest");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ attempt_id: attempt });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.attempt?.id).toBe("new-attempt");
  });

  it("404 на чужую попытку приходит ошибкой, а не пустым разбором", async () => {
    fetchMock.mockResolvedValue(failure("NOT_FOUND", "req-404", 404, "Попытка не найдена"));

    const result = await getRetest(attempt);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("NOT_FOUND");
      expect(result.error.message).toContain("не найдена");
    }
  });
});

describe("apiCached(): /progress* и сброс после мутаций (wave57-H)", () => {
  it("/progress в cacheableGetPrefixes: /progress/summary кэшируется в рамках user scope", async () => {
    expect(cacheableGetPrefixes).toContain("/progress");
    expect(cacheableGetPrefixes).toContain("/content-changelog");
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
