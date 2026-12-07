import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearSessionTokens,
  currentUserScope,
  getAccessToken,
  hasAccessToken,
  setSessionTokens,
} from "@/lib/auth/session";

const LEGACY_ACCESS_KEY = "mb_access_token";
const LEGACY_REFRESH_KEY = "mb_refresh_token";
const TRANSPORT_FLAG_KEY = "mb_auth_transport";

// Обновление сессии (single-flight, соседние вкладки, коды отказа, ?next=)
// проверяется в src/lib/auth/__tests__/refresh.test.ts — этот файл про хранение.

/** Минимальный JWT: сессии нужен только payload.sub (base64url). */
function jwt(sub: string): string {
  const payload = btoa(JSON.stringify({ sub }))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `header.${payload}.sig`;
}

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  // Обмен токенов на HttpOnly куки при входе — 204.
  fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

/** Вход: обмен токенов на HttpOnly куки + in-memory access. */
async function signIn(sub = "u1", refresh = "refresh-1") {
  await setSessionTokens(jwt(sub), refresh);
}

describe("хранение сессии", () => {
  it("setSessionTokens обменивает токены на куки и не пишет токены в localStorage", async () => {
    localStorage.setItem(LEGACY_ACCESS_KEY, "old");
    localStorage.setItem(LEGACY_REFRESH_KEY, "old");

    await setSessionTokens(jwt("u1"), "refresh-1");

    expect(getAccessToken()).toBe(jwt("u1"));
    expect(hasAccessToken()).toBe(true);
    // Токены ушли на сервер в обмен на куки.
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/auth/session");
    expect(JSON.parse(String(init.body))).toEqual({ access_token: jwt("u1"), refresh_token: "refresh-1" });
    // localStorage: только флаг транспорта; legacy-ключи удалены.
    expect(localStorage.getItem(TRANSPORT_FLAG_KEY)).toBe("cookie");
    expect(localStorage.getItem(LEGACY_ACCESS_KEY)).toBeNull();
    expect(localStorage.getItem(LEGACY_REFRESH_KEY)).toBeNull();
  });

  it("P-107: маркер прошлой сессии даёт hasToken до bootstrap", () => {
    clearSessionTokens();
    expect(hasAccessToken()).toBe(false);
    localStorage.setItem("mb_session_seen", "1");
    // Сессия в HttpOnly куках: токена в памяти нет, но UI не должен слать
    // вошедшего пользователя на /login после перезагрузки страницы.
    expect(hasAccessToken()).toBe(true);
  });

  it("clearSessionTokens снимает маркер прошлой сессии", async () => {
    await signIn();
    expect(hasAccessToken()).toBe(true);

    clearSessionTokens();

    expect(localStorage.getItem("mb_session_seen")).toBeNull();
    expect(hasAccessToken()).toBe(false);
  });

  it("clearSessionTokens чистит память и legacy-ключи", async () => {
    localStorage.setItem(LEGACY_ACCESS_KEY, "old");
    localStorage.setItem(LEGACY_REFRESH_KEY, "old");
    await signIn();
    clearSessionTokens();

    expect(getAccessToken()).toBeNull();
    expect(hasAccessToken()).toBe(false);
    expect(localStorage.getItem(LEGACY_ACCESS_KEY)).toBeNull();
    expect(localStorage.getItem(LEGACY_REFRESH_KEY)).toBeNull();
  });

  it("область кэша — sub in-memory токена; без токена — anon", async () => {
    await signIn("u1");
    expect(currentUserScope()).toBe("u1");

    clearSessionTokens();
    expect(currentUserScope()).toBe("anon");
  });
});
