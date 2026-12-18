/**
 * Единственный владелец сессии клиента: cookie-транспорт (RFC
 * docs/COOKIES-RFC-E1.md §3.3, этап 3) и ровно один refresh на все
 * параллельные 401.
 *
 * Токены живут в HttpOnly куках (mb_at/mb_rt), которые ставит и ротирует
 * сервер (`POST /api/auth/session`, `POST /api/auth/refresh`) — JavaScript их
 * не читает и никуда не пишет. Поверх этого модуль держит:
 *
 * 1. in-memory access-токен — единственный источник `Authorization: Bearer`
 *    для вызовов, идущих мимо same-origin прокси (кросс-доменные прямые
 *    запросы к воркеру, куда куки не идут). Он не персистится: перезагрузка
 *    страницы его теряет, восстановление — через `/api/auth/refresh`.
 * 2. Флаг `mb_auth_transport=cookie` в localStorage — метка версии транспорта,
 *    чтобы старые вкладки на localStorage не смешивали режимы.
 *
 * Legacy-ключи токенов (`mb_access_token`/`mb_refresh_token`) только
 * удаляются — никогда не читаются и не пишутся.
 */
// Тип из узкого модуля, не из барреля "@/lib/api": баррель стягивает весь
// домен api/*, который сам опирается на session — получался импорт-цикл
// в статическом графе (26 вариантов обхода, виден линтерам и бандлеру).
import type { ApiResult } from "@/lib/api/types";
import {
  markRefreshFinished,
  markRefreshStarted,
  otherTabRefreshAgeMs,
  publishRefreshFailure,
  publishRefreshSuccess,
  subscribeRefresh,
} from "./refresh-bus";

const AUTH_SESSION_URL = "/api/auth/session";
const AUTH_REFRESH_URL = "/api/auth/refresh";
const LEGACY_ACCESS_KEY = "mb_access_token";
const LEGACY_REFRESH_KEY = "mb_refresh_token";
const TRANSPORT_FLAG_KEY = "mb_auth_transport";
const TRANSPORT_FLAG_VALUE = "cookie";
/**
 * Метка «в этом браузере когда-то была сессия»: живёт в localStorage, поэтому
 * переживает перезагрузку страницы, когда in-memory токен уже потерян. По ней
 * гостевой bootstrap отличает вернувшегося пользователя (куки mb_rt могут быть
 * валидны — стоит пробовать refresh) от настоящего гостя (refresh звать бессмысленно
 * и он шумит 422 в консоли при каждом открытии /login).
 */
const SESSION_SEEN_KEY = "mb_session_seen";

/** Событие «сессия окончательно истекла»: refresh-токен отвергнут сервером. */
export const SESSION_EXPIRED_EVENT = "mbh:session-expired";

export type RefreshTokens = { access_token: string; refresh_token?: string };

/**
 * Сброс пользовательских кэшей при смене аккаунта регистрирует API-клиент —
 * так модуль сессии не зависит от кэшей контента и не создаёт цикл импортов.
 */
let resetUserScopedCaches: (() => void) | null = null;

export function registerUserScopeReset(reset: () => void): void {
  resetUserScopedCaches = reset;
}

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// --- in-memory состояние сессии (никогда не персистится) -------------------

let inMemoryAccessToken: string | null = null;
/**
 * «Сессия подтверждена сервером» без доступного access-токена: куки валидны,
 * но JavaScript их не видит. Ставится после успешного `/auth/me` по кукам.
 * Смерть сессии (logout/истечение) сбрасывает её вместе с токеном.
 */
let sessionAlive = false;

/** Считать сессию подтверждённой по кукам (после успешного /auth/me). */
export function markSessionAlive(): void {
  sessionAlive = true;
  const store = storage();
  if (store) {
    try {
      store.setItem(SESSION_SEEN_KEY, "1");
    } catch {
      /* приватный режим — маркер не ставится, refresh просто не вызовется */
    }
  }
}

/**
 * Была ли в этом браузере сессия (для решения «пробовать ли refresh на 401»).
 * true у вернувшегося пользователя даже после перезагрузки страницы.
 */
export function hasSessionMarker(): boolean {
  const store = storage();
  if (!store) return false;
  try {
    return store.getItem(SESSION_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

/** In-memory Bearer для кросс-доменных вызовов; null после перезагрузки страницы. */
export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

/**
 * Refresh-токен с этапа 3 недоступен клиенту (HttpOnly кука mb_rt, Path=/api/auth).
 * Оставлено для совместимости поверхности @/lib/api; всегда null.
 */
export function getRefreshToken(): string | null {
  return null;
}

/**
 * P-107: после перезагрузки in-memory токена нет, а сессия живёт в HttpOnly
 * куках до ответа `/auth/me`. UI-гейты `hasToken()` (`/tests`, `/homework`,
 * `/schedule`, админка) успевали отрисовать «Войдите» и не перепроверялись.
 * Маркер прошлой сессии — единственный признак, доступный до bootstrap;
 * настоящую авторизацию всё равно проверяет API (401 → refresh).
 */
export function hasAccessToken(): boolean {
  return !!inMemoryAccessToken || sessionAlive || hasSessionMarker();
}

/** С этапа 3 факт наличия refresh-куки клиенту неизвестен; всегда false. */
export function hasRefreshToken(): boolean {
  return false;
}

/** Payload JWT без проверки подписи: клиенту нужны только `sub` и `iat`. */
function tokenClaims(token: string): Record<string, unknown> | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    return json && typeof json === "object" ? (json as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Область кэша — `sub` из access-токена. Без in-memory токена (свежая загрузка
 * страницы на куках) даёт "anon": кэш в этом случае общий с гостевым, но живёт
 * только до перезагрузки вкладки, а авторизацию проверяет сам API.
 */
export function currentUserScope(): string | null {
  const token = inMemoryAccessToken;
  if (!token) return "anon";
  // Никогда не делим bucket кэша между непрозрачными или битыми токенами:
  // у такого токена нет `sub`, и любой общий ключ означал бы чужие данные.
  const claims = tokenClaims(token);
  if (!claims) return null;
  const part = typeof claims.sub === "string" && claims.sub ? claims.sub : null;
  if (!part) return null;
  return part;
}

/**
 * Возраст access-токена в миллисекундах по `iat`. `null` — токен непрозрачный
 * или выпущен без `iat` (тогда «свежесть» неизвестна).
 */
function accessTokenAgeMs(token: string | null = inMemoryAccessToken): number | null {
  if (!token) return null;
  const claims = tokenClaims(token);
  if (!claims || typeof claims.iat !== "number" || !Number.isFinite(claims.iat)) return null;
  const age = Date.now() - claims.iat * 1000;
  return Number.isFinite(age) ? Math.max(0, age) : null;
}

/** Удалить legacy-ключи токенов из localStorage (mb_theme/mb_app_theme не трогаем). */
export function clearLegacyTokenStorage(): void {
  const store = storage();
  if (!store) return;
  store.removeItem(LEGACY_ACCESS_KEY);
  store.removeItem(LEGACY_REFRESH_KEY);
}

/**
 * Сохранить сессию после входа/регистрации/Google-callback: in-memory токен +
 * обмен токенов на HttpOnly куки через POST /api/auth/session (same-origin).
 * В localStorage пишется только флаг транспорта; legacy-ключи удаляются.
 */
export async function setSessionTokens(access: string, refresh?: string): Promise<void> {
  const previousScope = currentUserScope();
  inMemoryAccessToken = access;
  sessionAlive = true;
  const nextScope = currentUserScope();
  const store = storage();
  if (store) {
    store.setItem(TRANSPORT_FLAG_KEY, TRANSPORT_FLAG_VALUE);
    try {
      store.setItem(SESSION_SEEN_KEY, "1");
    } catch {
      /* приватный режим */
    }
    clearLegacyTokenStorage();
  }
  // An access token for a different user must not keep the previous account's
  // caches alive.
  if (previousScope !== nextScope && resetUserScopedCaches) resetUserScopedCaches();
  try {
    await fetch(AUTH_SESSION_URL, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ access_token: access, ...(refresh ? { refresh_token: refresh } : {}) }),
      credentials: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    // Куки не поставились (например, офлайн) — последующие запросы получат 401
    // и пройдут обычный путь 401 → refresh, как любой протухший access.
  }
}

export function clearSessionTokens(): void {
  inMemoryAccessToken = null;
  sessionAlive = false;
  // Выход/отвергнутый refresh: маркер прошлой сессии больше не нужен, иначе
  // страницы считали бы пользователя вошедшим до первого 401 (P-107).
  const store = storage();
  if (store) {
    try {
      store.removeItem(SESSION_SEEN_KEY);
    } catch {
      /* приватный режим */
    }
  }
  clearLegacyTokenStorage();
  if (resetUserScopedCaches) resetUserScopedCaches();
}

function announceSessionExpired(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
  } catch {}
}

type RefreshAttempt = {
  accessToken: string | null;
  /** Код ошибки в словаре API-клиента; пустая строка — успех. */
  errorCode: string;
};

/**
 * Сколько времени access, только что полученный обновлением, считается свежим:
 * всплеск 401 (страница с десятками картинок и файлов) не должен превращаться
 * в десяток ротаций mb_rt. Ротация без нужды — единственный способ «порвать»
 * сессию: Supabase обнуляет её, если ротированный refresh-токен предъявят
 * повторно вне reuse-window.
 */
const FRESH_TOKEN_MS = 5_000;
/** Сколько ждать результат refresh соседней вкладки, прежде чем обновляться самому. */
const CROSS_TAB_WAIT_MS = 1_500;

let refreshPromise: Promise<RefreshAttempt> | null = null;
let crossTabListenerReady = false;

function refreshOk(token: string): RefreshAttempt {
  return { accessToken: token, errorCode: "" };
}

function refreshFailed(code: string): RefreshAttempt {
  return { accessToken: null, errorCode: code };
}

/** Свежий access этой (или принятый от соседней) вкладки — сеть не нужна. */
function freshAccessToken(): string | null {
  if (!inMemoryAccessToken) return null;
  const age = accessTokenAgeMs(inMemoryAccessToken);
  return age !== null && age < FRESH_TOKEN_MS ? inMemoryAccessToken : null;
}

/**
 * Принять access, добытый другой вкладкой: кука mb_rt ротирована там же, а
 * повторный refresh только добавил бы лишнюю ротацию.
 */
function adoptSharedAccess(token: string | null): void {
  if (!token) return; // соседняя вкладка не смогла обновить сессию
  const previousScope = currentUserScope();
  inMemoryAccessToken = token;
  sessionAlive = true;
  if (previousScope !== currentUserScope() && resetUserScopedCaches) resetUserScopedCaches();
}

function ensureCrossTabAdoption(): void {
  if (crossTabListenerReady) return;
  crossTabListenerReady = true;
  subscribeRefresh(adoptSharedAccess);
}

/** Дождаться токена от вкладки, которая обновляет сессию прямо сейчас. */
function waitForSharedAccess(): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeRefresh((token) => finish(token));
    function finish(token: string | null) {
      if (settled) return;
      settled = true;
      unsubscribe();
      if (timer) clearTimeout(timer);
      resolve(token);
    }
    timer = setTimeout(() => finish(null), CROSS_TAB_WAIT_MS);
  });
}

/**
 * Сериализация refresh между вкладками. Web Locks есть во всех актуальных
 * браузерах; без него остаётся метка в localStorage и ожидание канала.
 */
function withRefreshLock<T>(run: () => Promise<T>): Promise<T> {
  const locks =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & { locks?: LockManager }).locks
      : undefined;
  if (!locks || typeof locks.request !== "function") return run();
  try {
    return Promise.resolve(locks.request("mbh-auth-refresh", run));
  } catch {
    return run();
  }
}

function expireSession(code: string): RefreshAttempt {
  // Сервер уже очистил куки: refresh-токен отвергнут по-настоящему.
  clearSessionTokens();
  announceSessionExpired();
  return refreshFailed(code);
}

/**
 * POST /api/auth/refresh — сервер ротирует куки сам, в теле 200 отдаёт свежий
 * access для in-memory Bearer.
 *
 * 401 — refresh-токен отвергнут или куки mb_rt нет (маршрут чистит куки) →
 *       сессия завершена, SESSION_EXPIRED_EVENT → /login?next=… (BL-6).
 * 422 — старый контракт «нет куки» (сервер до BL-6) и кука с невалидным
 *       значением: у гостя это норма, у вернувшегося пользователя — сессия
 *       кончилась (иначе он упирался в «Сначала войдите» без перехода).
 * Всё остальное (403 CSRF/checkpoint, 408, 425, 429 rate limit Supabase, 5xx,
 * сеть, битый JSON) — временный сбой: сессию сохраняем и НЕ разлогиниваем.
 */
async function performRefresh(): Promise<RefreshAttempt> {
  markRefreshStarted();
  try {
    const res = await fetch(AUTH_REFRESH_URL, {
      method: "POST",
      headers: { Accept: "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    const text = await res.text();
    if (!res.ok) {
      let code = "";
      try {
        code = String((JSON.parse(text) as { error?: { code?: string } })?.error?.code || "");
      } catch {}
      if (res.status === 401) {
        // Гость (в этом браузере сессии не было — нет маркера): сервер отвечает 401
        // на отсутствие куки mb_rt, но это не «сессия истекла». Без этой проверки
        // событие SESSION_EXPIRED уводило гостя с главной на /login (регрессия
        // smoke 19.12 после перехода «нет куки» с 422 на 401).
        if (!hasSessionMarker()) return refreshFailed(code || "NO_SESSION");
        return expireSession(code || "INVALID_REFRESH");
      }
      if (res.status === 422) {
        if (!hasSessionMarker()) return refreshFailed(code || "MISSING_COOKIE");
        return expireSession(code || "MISSING_COOKIE");
      }
      return refreshFailed(code || "AUTH_TEMPORARY");
    }
    let parsed: { access_token?: unknown } | null = null;
    try {
      parsed = JSON.parse(text) as { access_token?: unknown };
    } catch {
      return refreshFailed("BAD_RESPONSE");
    }
    const access = typeof parsed?.access_token === "string" ? parsed.access_token : "";
    if (!access) return refreshFailed("BAD_RESPONSE");
    inMemoryAccessToken = access;
    sessionAlive = true;
    return refreshOk(access);
  } catch {
    return refreshFailed("NETWORK");
  } finally {
    markRefreshFinished();
  }
}

/** Тело обновления: внутри блокировки сначала смотрим, не сделал ли это кто-то другой. */
async function runRefreshLocked(force: boolean): Promise<RefreshAttempt> {
  if (!force) {
    const reused = freshAccessToken();
    if (reused) return refreshOk(reused);
    if (otherTabRefreshAgeMs() < CROSS_TAB_WAIT_MS) {
      const shared = await waitForSharedAccess();
      if (shared) return refreshOk(shared);
    }
  }
  return performRefresh();
}

async function runRefresh(force: boolean): Promise<RefreshAttempt> {
  if (!force) {
    const reused = freshAccessToken();
    if (reused) return refreshOk(reused);
  }
  ensureCrossTabAdoption();
  const attempt = await withRefreshLock(() => runRefreshLocked(force));
  if (attempt.accessToken) publishRefreshSuccess(attempt.accessToken);
  else publishRefreshFailure();
  return attempt;
}

/**
 * Single-flight обновление access-токена: одна сеть на вкладку, одно обновление
 * на все вкладки. Все пути (обычный запрос, картинки тренажёров, файлы
 * материалов, `refreshSession`) обязаны ходить сюда.
 */
function refreshOnce(force = false): Promise<RefreshAttempt> {
  if (!refreshPromise) {
    refreshPromise = runRefresh(force).finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

export function refreshAccessToken(): Promise<string | null> {
  return refreshOnce().then((attempt) => attempt.accessToken);
}

/** Совместимая с `ApiResult` форма для провайдера авторизации. */
export async function refreshSessionResult(): Promise<ApiResult<RefreshTokens>> {
  const attempt = await refreshOnce();
  if (attempt.accessToken) {
    return {
      ok: true,
      data: { access_token: attempt.accessToken },
      requestId: "client",
    };
  }
  return {
    ok: false,
    error: {
      code: attempt.errorCode || "REFRESH_FAILED",
      message: "Не удалось продлить сессию.",
    },
    requestId: "client",
  };
}
