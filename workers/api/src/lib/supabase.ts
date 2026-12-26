import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import type { Env } from "../env";
import { isHttpsUrl, requireEnv } from "../env.ts";
import { fetchWithTimeout } from "./fetch-with-timeout.ts";

/**
 * QA54-AUTH-FAST-FAIL: GoTrue при деградации (522) отвечает ~20 с, а прокси
 * рвёт запрос через ~45 с. Без таймаута supabase-js ждёт ответа всё это время.
 * 8 с — меньше таймаутов smoke/прокси, но с запасом на нормальный вход.
 */
export const AUTH_FETCH_TIMEOUT_MS = 8_000;

/**
 * Supabase Auth недоступен (5xx, 522, сеть, таймаут) — это не «истёк токен» и
 * не «неверный пароль». GoTrue при деградации отвечает 522/503/524, а
 * supabase-js отдаёт это как AuthRetryableFetchError (status 0 или 5xx).
 */
// REVIEW54: transient-ответы GoTrue (rate limit 429, таймаут 408, 425, 403)
// — не «неверный пароль»/«сессия истекла», а временный сбой апстрима.
// Такой же список — src/app/api/auth/refresh/route.ts (TRANSIENT_UPSTREAM_STATUS).
const TRANSIENT_AUTH_STATUSES = new Set([403, 408, 425, 429]);

export function isAuthUpstreamFailure(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { status?: unknown; name?: unknown };
  const status = Number(e.status);
  if (Number.isFinite(status) && (status >= 500 || TRANSIENT_AUTH_STATUSES.has(status))) return true;
  if (e.status === 0) return true;
  return String(e.name || "") === "AuthRetryableFetchError";
}

/** fetch для клиентов с Auth: обрывает зависший запрос к Supabase по таймауту. */
export function authFetch(
  input: Parameters<typeof fetch>[0],
  init: RequestInit = {},
  timeoutMs: number = AUTH_FETCH_TIMEOUT_MS,
): Promise<Response> {
  return fetchWithTimeout(input, { ...init, timeoutMs });
}

export function createUserClient(
  env: Env,
  accessToken: string,
  // Обычные data-запросы этим клиентом не должны получать 8-с authFetch
  // (тяжёлые чтения дольше). Опция — только для одиночных GoTrue-вызовов
  // вроде signOut, где нужен реальный обрыв запроса, а не только гонка.
  options: { authFetch?: boolean } = {},
): SupabaseClient {
  const url = requireEnv(env, "SUPABASE_URL");
  const anon = requireEnv(env, "SUPABASE_ANON_KEY");
  if (!isHttpsUrl(url)) {
    throw new Error("SUPABASE_URL must be HTTPS");
  }
  return createClient(url, anon, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      ...(options.authFetch ? { fetch: authFetch } : {}),
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

// authFetch (8 с) через global.fetch действует на ВСЕ fetch этого клиента, включая
// короткие PostgREST-запросы (external-platforms, caption-points, trainers/03-image).
// Тяжёлые данные этим клиентом не читаем — для них service/пользовательский клиент.
export function createAnonClient(env: Env): SupabaseClient {
  const url = requireEnv(env, "SUPABASE_URL");
  const anon = requireEnv(env, "SUPABASE_ANON_KEY");
  if (!isHttpsUrl(url)) {
    throw new Error("SUPABASE_URL must be HTTPS");
  }
  return createClient(url, anon, {
    global: { fetch: authFetch },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/** Optional admin client — only when service role is configured. Prefer RLS. */
export function createServiceClient(env: Env): SupabaseClient | null {
  const key = (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY || env.SUPABASE_SECRET_KEY)?.trim();
  if (!key) return null;
  const url = requireEnv(env, "SUPABASE_URL");
  if (!isHttpsUrl(url)) return null;
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export async function verifyBearerUser(
  env: Env,
  authorization: string | undefined
): Promise<{ user: User; accessToken: string } | null> {
  if (!authorization?.startsWith("Bearer ")) return null;
  const accessToken = authorization.slice(7).trim();
  if (!accessToken) return null;

  const client = createAnonClient(env);
  const { data, error } = await client.auth.getUser(accessToken);
  if (error) {
    // QA54-SESSION-EXPIRY: сбой/деградация GoTrue (522, сеть, таймаут) не
    // должен превращаться в 401 и «сессия истекла» — иначе клиент уходит в
    // refresh, который при лежащем Auth тоже не проходит, и пользователь
    // выглядит разлогиненным. Пробрасываем вверх → middleware отдаёт 503
    // AUTH_UPSTREAM (временный сбой), сессия на клиенте сохраняется.
    if (isAuthUpstreamFailure(error)) throw new Error("AUTH_UPSTREAM");
    return null;
  }
  if (!data.user) return null;
  return { user: data.user, accessToken };
}
