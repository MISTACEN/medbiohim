import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Env } from "../../env";
import { isHttpsUrl, requireEnv } from "../../env.ts";
import { ok, requestId } from "../../lib/response.ts";
import { authFetch, createAnonClient } from "../../lib/supabase.ts";
export const MAX_BODY = 16 * 1024;

/**
 * REVIEW54 Low: service/user-клиенты не имеют authFetch (он бы накрыл и тяжёлые
 * PostgREST-запросы), поэтому зависший GoTrue-вызов (admin.getUserById,
 * generateLink, signOut) ограничиваем дедлайном через Promise.race.
 */
// = AUTH_FETCH_TIMEOUT_MS из lib/supabase.ts; не импортируем константу, чтобы
// тестовые заглушки lib/supabase не обязаны были её экспортировать.
const AUTH_DEADLINE_MS = 8_000;

export function withAuthDeadline<T>(promise: Promise<T>, timeoutMs: number = AUTH_DEADLINE_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("AUTH_UPSTREAM")), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/**
 * Supabase Auth недоступен (5xx, сеть, таймаут) — это не «неверный пароль» и
 * не «истёк refresh». GoTrue при деградации отвечает 522/503/524, а supabase-js
 * отдаёт это как AuthRetryableFetchError (status 0 или 5xx). Такие ошибки
 * маршруты обязаны показывать как 503 AUTH_UPSTREAM, а не 401/400.
 *
 * Копия есть и в lib/supabase.ts (verifyBearerUser): импортировать её отсюда
 * в lib нельзя (цикл), а тестовые заглушки lib/supabase.ts не обязаны знать о
 * новом экспорте.
 */
// REVIEW54: transient-ответы GoTrue (429/408/425/403) — тоже апстрим, а не
// «неверный пароль»/«сессия истекла». Координация с копией в lib/supabase.ts —
// тест auth-upstream-map («копии совпадают»).
const TRANSIENT_AUTH_STATUSES = new Set([403, 408, 425, 429]);

export function isAuthUpstreamFailure(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { status?: unknown; name?: unknown };
  const status = Number(e.status);
  if (Number.isFinite(status) && (status >= 500 || TRANSIENT_AUTH_STATUSES.has(status))) return true;
  if (e.status === 0) return true;
  return String(e.name || "") === "AuthRetryableFetchError";
}

export async function readJson<T>(c: { req: { raw: Request } }): Promise<T | null> {
  const raw = await c.req.raw.clone().arrayBuffer();
  if (raw.byteLength > MAX_BODY) return null;
  try {
    return JSON.parse(new TextDecoder().decode(raw)) as T;
  } catch {
    return null;
  }
}

/**
 * Клиент с заголовками реального пользователя: GoTrue записывает User-Agent
 * и IP из запроса в сессию. Без пересылки все устройства выглядят как
 * Cloudflare-эгресс и «Неизвестное устройство».
 */
export function clientWithRealIdentity(c: { req: { header: (n: string) => string | undefined } }, env: Env): SupabaseClient {
  const url = requireEnv(env, "SUPABASE_URL");
  const anon = requireEnv(env, "SUPABASE_ANON_KEY");
  if (!isHttpsUrl(url)) throw new Error("SUPABASE_URL must be HTTPS");
  const userAgent = c.req.header("user-agent") || "unknown";
  const ip = clientIp(c);
  return createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: authFetch,
      headers: {
        "user-agent": userAgent,
        "x-forwarded-for": ip,
        "x-real-ip": ip,
      },
    },
  });
}

export function clientIp(c: { req: { header: (n: string) => string | undefined } }): string {
  return (
    c.req.header("cf-connecting-ip") ||
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

export function normalizeSession(session: {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  expires_at?: number;
  token_type?: string;
  user?: { id?: string; email?: string; app_metadata?: Record<string, unknown> };
}) {
  return {
    access_token: session.access_token ?? null,
    refresh_token: session.refresh_token ?? null,
    expires_in: session.expires_in ?? null,
    expires_at: session.expires_at ?? null,
    token_type: session.token_type ?? "bearer",
    user: session.user
      ? {
          id: session.user.id,
          email: session.user.email,
          role: (session.user.app_metadata as { role?: string } | undefined)?.role ?? null,
        }
      : null,
  };
}

export type TelegramSession =
  | { ok: true; session: ReturnType<typeof normalizeSession> }
  | { ok: false; code: string; message: string; status: number };

/**
 * Shared tail of both Telegram login routes (Mini App initData and the website
 * Login Widget): a verified Telegram identity is resolved to the linked account
 * and a Supabase session is minted server-side — the magic-link token is
 * consumed in-process and never emailed.
 */
export async function mintTelegramSession(
  service: SupabaseClient,
  env: Env,
  telegramUserId: number,
  rid: string
): Promise<TelegramSession> {
  const { data: account, error: accountError } = await service
    .from("telegram_accounts")
    .select("user_id")
    .eq("telegram_user_id", String(telegramUserId))
    .maybeSingle();
  if (accountError) {
    console.error("[auth:telegram-mint]", { stage: "account_lookup", code: accountError.code, requestId: rid });
    return { ok: false, code: "TELEGRAM_LOGIN_UNAVAILABLE", message: "Вход через Telegram временно недоступен", status: 503 };
  }

  const linkedUserId = account?.user_id ? String(account.user_id) : "";
  if (!linkedUserId) {
    return {
      ok: false,
      code: "TELEGRAM_NOT_LINKED",
      message: "Telegram не привязан. Привяжите аккаунт в Настройках → Telegram.",
      status: 409,
    };
  }

  let adminUserResult: Awaited<ReturnType<typeof service.auth.admin.getUserById>>;
  try {
    adminUserResult = await withAuthDeadline(service.auth.admin.getUserById(linkedUserId));
  } catch {
    console.error("[auth:telegram-mint]", { stage: "user_lookup_timeout", requestId: rid });
    return { ok: false, code: "AUTH_UPSTREAM", message: "Сервис авторизации временно недоступен", status: 503 };
  }
  const { data: adminUser, error: adminUserError } = adminUserResult;
  if (adminUserError || !adminUser?.user) {
    console.error("[auth:telegram-mint]", { stage: "user_lookup", code: adminUserError?.code, requestId: rid });
    return { ok: false, code: "AUTH_UPSTREAM", message: "Сервис авторизации временно недоступен", status: 503 };
  }

  const email = adminUser.user.email?.trim();
  if (!email) {
    // A profile without an email cannot receive a server-issued session.
    return {
      ok: false,
      code: "TELEGRAM_NO_EMAIL",
      message: "Для профиля не задан email. Обратитесь в поддержку.",
      status: 409,
    };
  }

  let linkResult: Awaited<ReturnType<typeof service.auth.admin.generateLink>>;
  try {
    linkResult = await withAuthDeadline(service.auth.admin.generateLink({ type: "magiclink", email }));
  } catch {
    console.error("[auth:telegram-mint]", { stage: "generate_link_timeout", requestId: rid });
    return { ok: false, code: "AUTH_UPSTREAM", message: "Сервис авторизации временно недоступен", status: 503 };
  }
  const { data: link, error: linkError } = linkResult;
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) {
    console.error("[auth:telegram-mint]", { stage: "generate_link", code: linkError?.code, requestId: rid });
    return { ok: false, code: "AUTH_UPSTREAM", message: "Сервис авторизации временно недоступен", status: 503 };
  }

  const anon = createAnonClient(env);
  const { data: otp, error: otpError } = await anon.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
  if (otpError || !otp.session) {
    console.error("[auth:telegram-mint]", { stage: "verify_otp", code: otpError?.code, requestId: rid });
    return { ok: false, code: "AUTH_UPSTREAM", message: "Сервис авторизации временно недоступен", status: 503 };
  }

  return { ok: true, session: normalizeSession(otp.session) };
}

/** POST /api/v1/auth/login */
