/**
 * Browser-side Supabase Auth helpers (OAuth + magic link).
 * Uses anon key only - never service_role.
 */

// Проект автора не подставляется: без NEXT_PUBLIC_SUPABASE_URL адрес пуст,
// а OAuth/magic link отвечают понятной ошибкой (нужен свой Supabase-проект).
const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/$/, "");

const SUPABASE_ANON = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();

export function getSupabaseUrl() {
  return SUPABASE_URL;
}

/** Redirect browser to Google OAuth via Supabase. */
export function startGoogleOAuth(redirectTo?: string) {
  if (typeof window === "undefined") return;
  if (!SUPABASE_URL) {
    // Форк без своего Supabase: не роняем onClick, а сообщаем в консоль и выходим.
    console.warn("NEXT_PUBLIC_SUPABASE_URL не задан — Google OAuth недоступен");
    return;
  }
  const appOrigin =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || window.location.origin;
  const redirect = redirectTo || `${appOrigin}/auth/callback`;
  const url =
    `${SUPABASE_URL}/auth/v1/authorize` +
    `?provider=google` +
    `&redirect_to=${encodeURIComponent(redirect)}`;
  window.location.href = url;
}

/**
 * OAuth-ответ Supabase приходит в hash (#access_token=… / #error=…).
 * Query-параметр error — это уже наша страница (например, причины отмены
 * Google), и глобальный перехватчик не должен его трогать: иначе
 * /login?error=… и /settings?error=… перезагружаются бесконечно.
 */
export function isOAuthCallbackHash(href: string): boolean {
  const index = String(href || "").indexOf("#");
  if (index < 0) return false;
  const hash = href.slice(index + 1);
  return (
    hash.includes("access_token=") ||
    hash.includes("error=") ||
    hash.includes("error_description=")
  );
}

export function parseOAuthTokensFromUrl(href: string): {
  access_token?: string;
  refresh_token?: string;
  error?: string;
  error_description?: string;
} {
  try {
    const u = new URL(href);
    const hash = u.hash.startsWith("#") ? u.hash.slice(1) : u.hash;
    const params = new URLSearchParams(hash || u.search);
    return {
      access_token: params.get("access_token") || undefined,
      refresh_token: params.get("refresh_token") || undefined,
      error: params.get("error") || undefined,
      error_description: params.get("error_description") || undefined,
    };
  } catch {
    return { error: "parse_failed" };
  }
}

export { SUPABASE_URL, SUPABASE_ANON };

/** Send passwordless magic link to email via Supabase OTP. */
export async function startMagicLink(email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const appOrigin =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    (typeof window !== "undefined" ? window.location.origin : "");
  const redirectTo = `${appOrigin}/auth/callback`;
  if (!SUPABASE_URL) {
    return { ok: false, error: "NEXT_PUBLIC_SUPABASE_URL не задан — вход по ссылке недоступен" };
  }
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/otp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON,
        Authorization: `Bearer ${SUPABASE_ANON}`,
      },
      body: JSON.stringify({
        email,
        // SA10: magic link не создаёт учётку — иначе появлялись аккаунты без
        // ФИО. Новый аккаунт заводится через /register, где имя обязательно.
        create_user: false,
        gotrue_meta_security: {},
        options: { emailRedirectTo: redirectTo },
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = body?.msg || body?.error_description || body?.error || `HTTP ${res.status}`;
      return { ok: false, error: String(msg) };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "network" };
  }
}
