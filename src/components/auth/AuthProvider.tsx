"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { SESSION_EXPIRED_EVENT, clearLegacyTokenStorage, hasSessionMarker, markSessionAlive } from "@/lib/auth/session";
import { isTemporaryAuthFailure } from "@/lib/retry";
import { rememberLastPath } from "@/lib/navigation";
import { clearTokens, hasToken, logoutSession, me, refreshSession, setTokens, telegramWebAppLogin } from "@/lib/api";
import { getTelegramInitData } from "@/lib/telegram-webapp";

/**
 * A Telegram Mini App is opened many times a day; the silent login must be
 * attempted at most once per page load, never in a retry loop.
 */
let telegramLoginAttempted = false;

export type AppUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  roles: string[];
  groupName?: string;
  course?: number;
  semester?: number;
  groupId?: string;
  groupCode?: string;
  groupRole?: "student" | "starosta";
  groups: Array<{ id: string; name: string; code?: string; course_number?: number; role_in_group?: "student" | "starosta" }>;
  /**
   * B-249: есть ли у пользователя загруженный аватар. Профиль отдаёт признак
   * (`has_uploaded_avatar` или сырой `avatar_key`), и только при нём имеет смысл
   * запрашивать `/storage/avatar/<id>` — иначе каждая страница получала 404.
   */
  hasAvatar?: boolean;
};

type AuthCtx = {
  user: AppUser | null;
  loading: boolean;
  /** Локальный маркер cookie-сессии: профиль ещё проверяется, но данные уже можно грузить. */
  sessionMarker: boolean;
  refresh: () => Promise<void>;
  logout: () => void;
};

const Ctx = createContext<AuthCtx>({
  user: null,
  loading: true,
  sessionMarker: false,
  refresh: async () => {},
  logout: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  // После перезагрузки HttpOnly-cookie недоступна JS, но маркер говорит, что
  // /auth/me не должен блокировать первичную загрузку данных. API остаётся
  // источником истины: 401 завершит сессию штатным путём.
  const [sessionMarker, setSessionMarker] = useState(() => hasSessionMarker());
  const [loading, setLoading] = useState(() => !hasSessionMarker());
  const [telegramNotice, setTelegramNotice] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  /** Когда профиль в последний раз подтверждался сервером. */
  const lastCheckedAt = useRef(0);

  // B-250: возврат после входа не должен зависеть от `?next=` в ссылке —
  // запоминаем последнюю содержательную страницу (сам вход сюда не попадает).
  useEffect(() => {
    if (typeof window === "undefined") return;
    rememberLastPath(`${window.location.pathname}${window.location.search}`);
  }, [pathname]);

  /**
   * The session module clears the tokens only when the refresh token was explicitly
   * rejected. Temporary API outages never reach here, so this is a real sign-out, and
   * the user returns to the page they were on after signing in again.
   */
  useEffect(() => {
    const onExpired = () => {
      setUser(null);
      setSessionMarker(false);
      setLoading(false);
      if (typeof window === "undefined") return;
      if (window.location.pathname.startsWith("/login")) return;
      // Imperative read in an event handler (not render): parse the live URL
      // so the whole provider does not need a Suspense boundary for the hook.
      const current = new URL(window.location.href);
      const next = `${current.pathname}${current.search}`;
      router.replace(`/login?next=${encodeURIComponent(next)}`);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [router]);

  const refresh = useCallback(async () => {
    try {
      // Cookie-транспорт (RFC docs/COOKIES-RFC-E1.md §3.3, этап 3): сессию
      // подтверждает лёгкий same-origin /auth/me — HttpOnly куки уходят сами,
      // localStorage не читается. 401 → один серверный refresh (ротация
      // mb_rt + свежий access в теле) → повтор; оба мимо → гость.
      let res = await me();
      if (!res.ok && res.error.code === "UNAUTHORIZED") {
        // Refresh имеет смысл только если в этом браузере уже была сессия
        // (маркер в localStorage): у настоящего гостя куки mb_rt нет, и запрос
        // refresh каждый раз шумел 422 в консоли при открытии /login.
        if (hasSessionMarker()) {
          let refreshed = await refreshSession();
          if (!refreshed.ok && isTemporaryAuthFailure(refreshed.error.code)) {
            await new Promise((resolve) => setTimeout(resolve, 600));
            refreshed = await refreshSession();
          }
          if (refreshed.ok) {
            // Свежий access уже в памяти (refreshSessionResult); повторяем профиль.
            res = await me();
          }
        }
      }
      if (!res.ok && isTemporaryAuthFailure(res.error.code)) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        res = await me();
      }
      if (!res.ok) {
        // A service/database outage must not turn into an accidental logout:
        // при временном сбое оставляем ранее подтверждённого пользователя.
        // Отвергнутый refresh (401/422) уже очистил сессию в модуле сессии.
        setUser((previous) => (isTemporaryAuthFailure(res.error.code) ? previous : null));
        return;
      }
      markSessionAlive();
      setSessionMarker(true);
      const data = res.data as {
        user?: { id?: string; full_name?: string; email?: string; name?: string; has_uploaded_avatar?: boolean; avatar_key?: string | null; avatar_url?: string | null };
        roles?: string[];
        groups?: Array<{ id: string; name: string; code?: string; course_number?: number; role_in_group?: "student" | "starosta" }>;
        course?: number | null;
        semester?: number | null;
        current_group?: { id: string; name: string; code?: string; course_number?: number; role_in_group?: "student" | "starosta" } | null;
      };
      const u = data.user || {};
      const roles = Array.isArray(data.roles)
        ? [...new Set(data.roles.map((role) => String(role || "").trim().toLowerCase()).filter(Boolean))]
        : [];
      const groups = Array.isArray(data.groups) ? data.groups : [];
      const primary = data.current_group || groups[0];
      const primaryRole = roles.includes("admin")
        ? "admin"
        : roles.includes("moderator")
          ? "moderator"
          : roles[0] || "student";
      setUser({
        id: String(u.id || ""),
        name: String(u.full_name || u.name || u.email || "Пользователь"),
        email: String(u.email || ""),
        // A canonical privileged role must take precedence over student, regardless of array order.
        role: primaryRole,
        roles,
        groupId: primary?.id,
        groupName: primary?.name || primary?.code,
        groupCode: primary?.code,
        groupRole: primary?.role_in_group,
        course: data.course ?? primary?.course_number ?? undefined,
        semester: data.semester ?? undefined,
        groups,
        // B-249: `undefined` = старая сборка воркера признак не прислала —
        // тогда ведём себя как раньше (запрос), `false` = аватара нет.
        hasAvatar: typeof u.has_uploaded_avatar === "boolean" ? u.has_uploaded_avatar : undefined,
      });
    } catch {
      // Keep the stored credentials when profile loading fails unexpectedly.
      // A later navigation/reload or the visibility revalidate below recovers
      // after the API comes back — no accidental logout.
    } finally {
      lastCheckedAt.current = Date.now();
      setLoading(false);
    }
  }, []);

  /**
   * B-250: вкладка, простоявшая час-два, возвращается из фона с уже истёкшим
   * access и не подтверждает сессию до первого клика. Перепроверяем профиль при
   * возврате в фокус и при восстановлении из bfcache — refresh идёт один и тот
   * же (single-flight), поэтому это стоит одного лёгкого /auth/me.
   */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const revalidate = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (Date.now() - lastCheckedAt.current < 5 * 60_000) return;
      void refresh();
    };
    document.addEventListener("visibilitychange", revalidate);
    window.addEventListener("pageshow", revalidate);
    return () => {
      document.removeEventListener("visibilitychange", revalidate);
      window.removeEventListener("pageshow", revalidate);
    };
  }, [refresh]);

  /**
   * Silent Telegram Mini App login, then the regular profile load.
   * Any failure is swallowed: a browser user must never be blocked or alarmed.
   */
  const bootstrap = useCallback(async () => {
    // Этап 3 (RFC §3.3): одноразовая чистка legacy-ключей токенов в
    // localStorage (mb_theme/mb_app_theme не трогаем) при первом заходе
    // новой версии.
    clearLegacyTokenStorage();
    const initData = getTelegramInitData();
    if (initData && !hasToken() && !telegramLoginAttempted) {
      telegramLoginAttempted = true;
      try {
        const result = await telegramWebAppLogin(initData);
        if (result.ok) {
          const data = result.data as { access_token?: string; refresh_token?: string } | null;
          // setTokens обменивает токены на HttpOnly куки (POST /api/auth/session)
          // и держит access только в памяти; localStorage не используется.
          if (data?.access_token) await setTokens(data.access_token, data.refresh_token);
        } else if (result.error.code === "TELEGRAM_NOT_LINKED" || result.error.code === "TELEGRAM_NO_EMAIL") {
          // Soft notice only: the user can still browse and log in normally.
          setTelegramNotice(true);
        }
      } catch {
        // Stay silent and continue as a normal browser session.
      }
    }
    await refresh();
  }, [refresh]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const logout = useCallback(() => {
    // Сервер ревокает refresh-токен и очищает куки; клиент чистит in-memory
    // токен и legacy localStorage-ключи.
    logoutSession();
    clearTokens();
    setUser(null);
    setSessionMarker(false);
    setLoading(false);
  }, []);

  const value = useMemo(
    () => ({ user, loading, sessionMarker, refresh, logout }),
    [user, loading, sessionMarker, refresh, logout]
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      {telegramNotice ? (
        <div
          role="status"
          className="fixed inset-x-3 bottom-3 z-50 rounded-2xl border border-[var(--status-warn-border)]/80 bg-[var(--status-warn-bg)] px-4 py-3 text-sm text-[var(--status-warn-fg)] shadow-lg dark:border-[var(--status-warn-border)]/50 dark:bg-[var(--status-warn-fg)]/40 dark:text-[var(--status-warn-fg)]"
        >
          <div className="font-bold">Telegram не привязан</div>
          <p className="mt-1 leading-relaxed opacity-95">
            Привяжите аккаунт в{" "}
            <Link className="font-semibold underline" href="/settings">
              Настройках → Telegram
            </Link>
            , чтобы вход из Telegram выполнялся автоматически.
          </p>
          <button type="button" className="mt-2 text-xs font-semibold underline" onClick={() => setTelegramNotice(false)}>
            Скрыть
          </button>
        </div>
      ) : null}
    </Ctx.Provider>
  );
}

export function useAuth() {
  return useContext(Ctx);
}
