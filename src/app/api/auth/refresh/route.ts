import { NextRequest, NextResponse } from "next/server";
import {
  REFRESH_COOKIE,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  clearAuthCookies,
  csrfRejected,
  isNonEmptyToken,
  jsonError,
  normalizeAccessTtl,
  setAuthCookies,
} from "../_auth-cookies";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// RFC docs/COOKIES-RFC-E1.md §3.3 (этап 3): ответ 200 содержит {access_token} в
// теле — клиент обновляет in-memory Bearer для кросс-доменных вызовов (HttpOnly
// куку JavaScript не видит). transient=true значит «сервис Auth мог быть
// недоступен» — сессию нельзя разлогинивать (502, куки сохраняются); иначе
// refresh-токен отвергнут — куки очищаются, клиент завершает сессию.
type RefreshOutcome =
  | { ok: true; accessToken: string; refreshToken: string; accessTtl: number }
  | { ok: false; transient: boolean };

// Single-flight per instance (RFC §6): Supabase rotates the refresh token on
// every use, so concurrent refreshes with the same token would invalidate each
// other. Parallel requests sharing one refresh token await the same promise.
const inFlightRefreshes = new Map<string, Promise<RefreshOutcome>>();

function refreshWithSingleFlight(refreshToken: string): Promise<RefreshOutcome> {
  const existing = inFlightRefreshes.get(refreshToken);
  if (existing) return existing;
  const promise = performSupabaseRefresh(refreshToken).finally(() => {
    inFlightRefreshes.delete(refreshToken);
  });
  inFlightRefreshes.set(refreshToken, promise);
  return promise;
}

/**
 * Отказы Supabase Auth, после которых refresh-токен НЕ отвергнут: rate limit,
 * таймаут, «попробуйте позже», временная блокировка проекта. Раньше любой
 * не-5xx ответ (кроме самого 401) считался отказом в токене: маршрут отвечал
 * 401 INVALID_REFRESH, чистил куки, и один краткий сбой Supabase навсегда
 * выкидывал пользователя на /login (B-250).
 */
const TRANSIENT_UPSTREAM_STATUS = new Set([403, 408, 425, 429]);

async function performSupabaseRefresh(refreshToken: string): Promise<RefreshOutcome> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return { ok: false, transient: true };
  try {
    const base = new URL(SUPABASE_URL);
    if (base.protocol !== "https:") return { ok: false, transient: true };
    const url = new URL("/auth/v1/token", base);
    url.searchParams.set("grant_type", "refresh_token");
    const res = await fetch(url, {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return { ok: false, transient: res.status >= 500 || TRANSIENT_UPSTREAM_STATUS.has(res.status) };
    }
    const data = (await res.json()) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown };
    if (!isNonEmptyToken(data.access_token) || !isNonEmptyToken(data.refresh_token)) return { ok: false, transient: false };
    return {
      ok: true,
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      accessTtl: normalizeAccessTtl(data.expires_in),
    };
  } catch {
    // Таймаут/сбой сети до Supabase — временный, а не отказ в доступе.
    return { ok: false, transient: true };
  }
}

// POST /api/auth/refresh — reads mb_rt, rotates both cookies atomically in one
// response and returns the fresh access token in the JSON body (этап 3).
export async function POST(req: NextRequest) {
  if (csrfRejected(req)) {
    return jsonError(403, "CSRF_REJECTED", "Запрос отклонён CSRF-проверкой");
  }

  const refreshValue = req.cookies.get(REFRESH_COOKIE)?.value || "";
  if (!refreshValue) {
    // BL-6: куки mb_rt нет — сессии нет. Отвечаем 401, как и на отвергнутый
    // refresh-токен: клиент (src/lib/auth/session.ts) на 401 завершает сессию и
    // шлёт SESSION_EXPIRED_EVENT, AuthProvider уводит на /login?next=… Раньше
    // здесь отвечали 422 MISSING_COOKIE без очистки кук и без 401 — вернувшийся
    // пользователь видел «Сначала войдите» вместо формы входа
    // (docs/BETA-BLOCKERS-2026-12-07.md, B-250 п.5).
    return clearAuthCookies(jsonError(401, "INVALID_REFRESH", "Сессия истекла"));
  }
  if (!isNonEmptyToken(refreshValue)) {
    // Кука есть, но значение невалидно (длиннее 4096 символов) — 422.
    return jsonError(422, "INVALID_COOKIE", "Кука mb_rt некорректна");
  }
  const refreshToken = refreshValue;

  const outcome = await refreshWithSingleFlight(refreshToken);
  if (!outcome.ok) {
    if (outcome.transient) {
      return jsonError(502, "UPSTREAM", "Сервис авторизации временно недоступен");
    }
    return clearAuthCookies(jsonError(401, "INVALID_REFRESH", "Сессия истекла"));
  }

  const res = NextResponse.json(
    { ok: true, access_token: outcome.accessToken },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
  return setAuthCookies(res, outcome.accessToken, outcome.refreshToken, outcome.accessTtl);
}
