/**
 * Низкоуровневый транспорт same-origin API (TECH-AUDIT-PLAN-2026-10-27 §6, D5).
 * Поведение не менялось при выносе из src/lib/api.ts: те же таймауты, журнал
 * `mbh:api-log`, отмена/таймаут, 401 → один refresh и классификация ошибок.
 */
import { describeApiError, friendlyApiError } from "@/lib/errors";
import { isTemporaryFailure, withRetry } from "@/lib/retry";
import { currentUserScope, getAccessToken, refreshAccessToken } from "@/lib/auth/session";
import { API_URL } from "../endpoints";
import type { ApiResult } from "./types";

export { API_URL };

/** RequestInit plus an optional per-call timeout (AI generation needs longer than 20 s). */
export type ApiRequestInit = RequestInit & {
  timeoutMs?: number;
  /**
   * Разрешить повтор не-GET запроса при временном отказе сервера (403/429/5xx).
   * Включается только там, где повтор безопасен: сохранение ответа перезаписывает
   * то же поле тем же значением, поэтому дубля не будет.
   */
  retryTransient?: boolean;
};

/** Отказы, после которых повтор записи безопасен: сервер ничего не применил. */
const TRANSIENT_WRITE = new Set(["FORBIDDEN", "RATE_LIMITED", "TOO_MANY_REQUESTS", "SERVICE_UNAVAILABLE"]);

/** Код ошибки по HTTP-статусу, когда сервер не прислал свой. */
function codeForStatus(status: number): string {
  if (status === 401) return "UNAUTHORIZED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 429) return "RATE_LIMITED";
  if (status >= 500) return "UPSTREAM";
  return "";
}

/**
 * B-129: единственная точка, где ответ сервера превращается в `ApiResult`.
 *
 * Здесь же гасится английский текст платформы. Vercel Security Checkpoint
 * отвечает 403 вообще без конверта — `{"error":"challenge"}` или просто
 * `challenge`, — и раньше такая строка доезжала до баннера ошибки как есть.
 * Теперь любое машинное сообщение заменяется текстом `friendlyApiError`.
 */
function normalizeApiResult<T>(parsed: unknown, status: number): ApiResult<T> {
  if (!parsed || typeof parsed !== "object") return parsed as ApiResult<T>;
  const body = parsed as Record<string, unknown>;
  // Нормальный успешный конверт и «сырые» данные без конверта не трогаем.
  if (body.ok === true) return parsed as ApiResult<T>;
  if (body.ok !== false && !("error" in body)) return parsed as ApiResult<T>;

  const raw = body.error;
  const fromObject = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  const code = String(
    (fromObject?.code as string) || (body.code as string) || codeForStatus(status) || ""
  ).trim().toUpperCase();
  const rawMessage =
    typeof raw === "string"
      ? raw
      : String((fromObject?.message as string) || (body.message as string) || "");

  // Хостинг может ответить «приложение ещё поднимается» (Layero: X-Layero-Screen,
  // тело {error:"backend_starting", retry_after:2}, статус 503). Это не отказ
  // сервиса, а холодный старт: код отдельный, чтобы интерфейс предложил повтор.
  const retryAfter = Number((body.retry_after as number) || 0) || 0;
  const starting = status === 503 && (String(body.error || "") === "backend_starting" || retryAfter > 0);
  const finalCode = starting ? "BACKEND_STARTING" : code;
  const error: { code: string; message: string; details?: unknown; retryAfter?: number } = {
    code: finalCode,
    message: friendlyApiError({ code: finalCode, message: rawMessage }, status),
  };
  if (starting && retryAfter > 0) error.retryAfter = retryAfter;
  if (fromObject && "details" in fromObject) error.details = fromObject.details;
  return {
    ok: false,
    error,
    requestId: String((body.requestId as string) || ""),
  };
}

function notifyApiLoading(type: "start" | "end") {
  if (typeof window === "undefined") return;
  try { window.dispatchEvent(new CustomEvent(type === "start" ? "mbh:api-start" : "mbh:api-end")); } catch {}
}

/**
 * C3 резервного контура Layero (docs/DEPLOY-LAYERO.md): N сетевых сбоев подряд
 * по /api/v1 — канал до воркера недоступен, фронт показывает баннер резервного
 * зеркала. Любой успешный ответ (даже 4xx/5xx — это ответ сервера) сбрасывает
 * счётчик и поднимает баннер.
 */
const CHANNEL_FAILURE_LIMIT = 3;
let channelFailures = 0;
function notifyChannel(ok: boolean) {
  if (typeof window === "undefined") return;
  if (ok) {
    if (channelFailures !== 0) {
      channelFailures = 0;
      try { window.dispatchEvent(new CustomEvent("mbh:api-channel-up")); } catch {}
    }
    return;
  }
  channelFailures += 1;
  if (channelFailures >= CHANNEL_FAILURE_LIMIT) {
    try { window.dispatchEvent(new CustomEvent("mbh:api-channel-down")); } catch {}
  }
}

async function request(path: string, options: ApiRequestInit = {}, tokenOverride?: string): Promise<{ res: Response; text: string }> {
  const headers: Record<string, string> = { Accept: "application/json", ...(options.headers as Record<string, string> | undefined) };
  const isForm = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (options.body && !isForm && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  // Cookie-транспорт (RFC docs/COOKIES-RFC-E1.md §3.3, этап 3): same-origin
  // запросы аутентифицируются HttpOnly кукой mb_at (credentials: "same-origin").
  // localStorage больше не читается. Bearer из памяти прикрепляется, только
  // когда он есть (после входа/refresh) — он же обслуживает вызовы, идущие
  // мимо прокси, куда куки кросс-домен не доставляет.
  const token = tokenOverride ?? getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  // Ask for transport tracing only while in the admin area. The server independently
  // verifies the canonical database admin role before it returns any diagnostic header.
  if (typeof window !== "undefined" && window.location.pathname.startsWith("/admin")) {
    headers["X-MBH-Transport-Diagnostics"] = "1";
  }

  // One controller combines the caller's cancellation with the client timeout.
  // Passing options.signal directly would disable the timeout whenever a caller
  // supplied its own AbortSignal.
  const controller = new AbortController();
  const externalSignal = options.signal;
  const abortFromCaller = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", abortFromCaller, { once: true });
  }
  const timeout = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? ((options.method || "GET").toUpperCase() === "GET" ? 12000 : 20000),
  );
  const startedAt = Date.now();
  const method = (options.method || "GET").toUpperCase();
  try {
    const res = await fetch(`${API_URL}${path.startsWith("/") ? path : `/${path}`}`, { ...options, headers, credentials: "same-origin", cache: "no-store", signal: controller.signal });
    if (typeof window !== "undefined") {
      const source = res.headers.get("x-mbh-api-source");
      if (source) {
        const fallback = source === "spaceweb-fallback" || source === "compatibility-fallback" || res.headers.get("x-mbh-transport-fallback") === "true";
        window.dispatchEvent(new CustomEvent("mbh:api-transport", { detail: {
          source,
          fallback,
          path: path.split("?")[0],
          at: Date.now(),
        } }));
      }
    }
    if (typeof window !== "undefined") {
      const safePath = path.split("?")[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ":id");
      const source = res.headers.get("x-mbh-api-source") || "unknown";
      const entry = { at: Date.now(), method, path: safePath, status: res.status, durationMs: Date.now() - startedAt, source, requestId: res.headers.get("x-request-id") || "", fallback: source.includes("fallback") || res.headers.get("x-mbh-transport-fallback") === "true", ok: res.ok, kind: "response" };
      try {
        const key = "mbh:api-log-buffer";
        const prior = JSON.parse(sessionStorage.getItem(key) || "[]");
        sessionStorage.setItem(key, JSON.stringify([entry, ...(Array.isArray(prior) ? prior : [])].slice(0, 1000)));
      } catch {}
      window.dispatchEvent(new CustomEvent("mbh:api-log", { detail: entry }));
    }
    notifyChannel(true);
    return { res, text: await res.text() };
  } catch (error) {
    // Отмена вызывающей стороной и таймаут клиента — не «нет связи»: первая
    // вообще не ошибка (страница ушла/сменились зависимости), второй даёт
    // отдельный код. Иначе отменённый запрос повторялся бы как сетевой сбой.
    const cancelled = Boolean(externalSignal?.aborted);
    const timedOut = !cancelled && controller.signal.aborted;
    if (typeof window !== "undefined") {
      const safePath = path.split("?")[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ":id");
      const entry = { at: Date.now(), method, path: safePath, status: 0, durationMs: Date.now() - startedAt, source: "unavailable", requestId: "", fallback: false, ok: false, kind: cancelled ? "cancelled" : timedOut ? "timeout" : "network_error" };
      try {
        const key = "mbh:api-log-buffer";
        const prior = JSON.parse(sessionStorage.getItem(key) || "[]");
        sessionStorage.setItem(key, JSON.stringify([entry, ...(Array.isArray(prior) ? prior : [])].slice(0, 1000)));
      } catch {}
      window.dispatchEvent(new CustomEvent("mbh:api-log", { detail: entry }));
    }
    if (cancelled || timedOut) {
      const classified = new Error(cancelled ? "Запрос отменён" : "Сервер отвечает слишком долго");
      classified.name = cancelled ? "AbortError" : "TimeoutError";
      (classified as Error & { code?: string }).code = cancelled ? "ABORTED" : "TIMEOUT";
      throw classified;
    }
    // Отмена и таймаут — не «нет связи»: они не учитываются в канале.
    notifyChannel(false);
    throw error;
  } finally {
    clearTimeout(timeout);
    if (externalSignal) externalSignal.removeEventListener("abort", abortFromCaller);
  }
}

async function requestOnce<T>(path: string, options: ApiRequestInit): Promise<ApiResult<T>> {
  try {
    let { res, text } = await request(path, options);
    // 401 — истёк access-токен. Один раз обновляем сессию и повторяем запрос:
    // без этого сохранение ответа падало одной попыткой и терялось.
    //
    // 403 — это отказ в правах, а не истёкшая аутентификация: WAF/checkpoint,
    // роли из БД, закрытый раздел. Refresh на 403 бесполезен (права берутся из
    // `user_roles` в БД, а не из токена), зато каждая лишняя ротация mb_rt
    // расширяет окно reuse-детекции Supabase и может обнулить всю сессию
    // (B-250). Поэтому обновляемся только по 401.
    if (res.status === 401 && path !== "/auth/refresh") {
      const access = await refreshAccessToken();
      if (access) ({ res, text } = await request(path, options, access));
    }
    try {
      return normalizeApiResult<T>(JSON.parse(text), res.status);
    } catch {
      // 403 без JSON — это отказ доступа (checkpoint/WAF), а не «битый ответ».
      const code = res.status === 403 ? "FORBIDDEN" : "BAD_RESPONSE";
      return { ok: false, error: { code, message: friendlyApiError({ code }, res.status) }, requestId: res.headers.get("x-request-id") || "client" };
    }
  } catch (cause) {
    // Код отмены/таймаута проставляет request(); всё остальное — сетевой сбой.
    // ABORTED нет в списке временных сбоев, поэтому повторной отправки не будет.
    const causeCode = String((cause as { code?: string } | null)?.code || "");
    const code = causeCode === "ABORTED" ? "ABORTED" : causeCode === "TIMEOUT" ? "TIMEOUT" : "NETWORK";
    return { ok: false, error: { code, message: describeApiError({ code }) }, requestId: "client" };
  }
}

/**
 * Склейка одинаковых GET-запросов (У-395, B-179/B-203).
 *
 * Разные части одной страницы просят один и тот же URL почти одновременно
 * (ядро страницы предмета и её панель — `/subjects-catalog`, «Учёба» —
 * `/academic/state`, `/progress`, `/my/assignments`). Два одинаковых GET в
 * полёте не должны превращаться в два сетевых запроса: второй ждёт тот же
 * ответ. После ответа ключ живёт ещё `GET_COALESCE_TTL_MS` — блоки монтируются
 * в соседних коммитах React и без этого окна успевают сходить повторно.
 *
 * Ключ — `method+path+userScope`: смена аккаунта не должна отдавать чужой ответ.
 *
 * Отмена считается по подписчикам, а не по первому ушедшему: `AbortSignal`
 * вызывающей стороны обрывает только её ожидание (`ABORTED`), а общий запрос
 * живёт, пока в нём есть подписчики. Когда последний ушёл, контроллер
 * общей заявки гасит сеть — «ушли со страницы» не оставляет висящих fetch.
 */
const GET_COALESCE_TTL_MS = 1_000;
type SharedGet = {
  promise: Promise<ApiResult<any>>;
  at: number;
  subscribers: number;
  controller: AbortController;
  settled: boolean;
};
const inFlightGets = new Map<string, SharedGet>();

/** Сброс окна склейки (invalidateApiCache и тесты). */
export function clearRequestCoalesceCache(): void {
  inFlightGets.clear();
}

/** Живые (не завершённые) склейки — для `?debug=api` и тестов (У-419). */
export function inFlightStats(): { key: string; subscribers: number; ageMs: number }[] {
  const now = Date.now();
  return [...inFlightGets.entries()]
    .filter(([, entry]) => !entry.settled)
    .map(([key, entry]) => ({ key, subscribers: entry.subscribers, ageMs: now - entry.at }));
}

const ABORTED_RESULT: ApiResult<any> = {
  ok: false,
  error: { code: "ABORTED", message: "Запрос отменён" },
  requestId: "client",
};

/** Ждать общий промис, но не дольше, чем живёт подписка вызывающей стороны. */
function waitWithSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T | typeof ABORTED_RESULT> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.resolve(ABORTED_RESULT);
  return new Promise((resolve) => {
    const onAbort = () => resolve(ABORTED_RESULT);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => { signal.removeEventListener("abort", onAbort); resolve(value); },
      (error) => { signal.removeEventListener("abort", onAbort); resolve(error); },
    );
  });
}

function isCoalescable(path: string, options: ApiRequestInit): boolean {
  const method = (options.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") return false;
  // Тело и явный запрет кэша означают «нужен свежий ответ» — не склеиваем.
  if (options.body != null) return false;
  if (options.cache === "no-store" || options.cache === "reload") return false;
  return Boolean(path);
}

export async function api<T>(path: string, options: ApiRequestInit = {}): Promise<ApiResult<T>> {
  if (!isCoalescable(path, options)) {
    const result = await apiOnce<T>(path, options);
    // Запись могла изменить то, что читали соседние блоки: окно склейки снимаем.
    if ((options.method || "GET").toUpperCase() !== "GET") clearRequestCoalesceCache();
    return result;
  }
  // Непрозрачный или битый токен (null) не кэшируем вовсе: иначе его запросы
  // попали бы в общий bucket и вернули чужие данные.
  const userScope = currentUserScope();
  if (userScope === null) return apiOnce<T>(path, options);

  const method = (options.method || "GET").toUpperCase();
  const key = `${userScope} ${method} ${path}`;
  const now = Date.now();
  let entry = inFlightGets.get(key);
  // Завершённая заявка живёт только окно склейки; оборванная — не переиспользуется.
  if (entry && (entry.controller.signal.aborted || (entry.settled && now - entry.at >= GET_COALESCE_TTL_MS))) {
    inFlightGets.delete(key);
    entry = undefined;
  }
  if (!entry) {
    const controller = new AbortController();
    const shared: SharedGet = { promise: Promise.resolve(ABORTED_RESULT), at: now, subscribers: 0, controller, settled: false };
    shared.promise = apiOnce<T>(path, { ...options, signal: controller.signal }).finally(() => {
      shared.settled = true;
    });
    inFlightGets.set(key, shared);
    entry = shared;
  }
  entry.subscribers += 1;
  const result = await waitWithSignal<ApiResult<T>>(entry.promise as Promise<ApiResult<T>>, options.signal ?? undefined);
  entry.subscribers -= 1;
  // Последний подписчик ушёл до ответа — гасим и общий запрос.
  if (entry.subscribers === 0 && !entry.settled) {
    entry.controller.abort();
    inFlightGets.delete(key);
  }
  if (result === ABORTED_RESULT) return ABORTED_RESULT as ApiResult<T>;
  // Общая заявка могла быть погашена чужим уходом со страницы: повторяем свою.
  if (!result.ok && result.error.code === "ABORTED" && !options.signal?.aborted) {
    inFlightGets.delete(key);
    return apiOnce<T>(path, options);
  }
  return result;
}

async function apiOnce<T>(path: string, options: ApiRequestInit = {}): Promise<ApiResult<T>> {
  notifyApiLoading("start");
  try {
    const method = (options.method || "GET").toUpperCase();
    // Only idempotent reads are retried, and only after a temporary failure:
    // a rejected write must never be sent twice.
    if (method === "GET" || method === "HEAD") {
      return await withRetry(
        () => requestOnce<T>(path, options),
        (result) => !result.ok && isTemporaryFailure(result.error.code),
      );
    }
    if (options.retryTransient) {
      return await withRetry(
        () => requestOnce<T>(path, options),
        (result) => !result.ok && (isTemporaryFailure(result.error.code) || TRANSIENT_WRITE.has(String(result.error.code || "").toUpperCase())),
        { attempts: 3, baseDelayMs: 900, maxDelayMs: 4000 },
      );
    }
    return await requestOnce<T>(path, options);
  } finally {
    notifyApiLoading("end");
  }
}

// --- fetchBlob: потоки (PDF, изображения, CSV) мимо JSON-конверта ----------
// У-397/A-22: у api() контракт `ApiResult<T>` (JSON.parse текста), поэтому
// бинарные ответы 9 раз обходили транспорт руками — каждый со своим таймаутом,
// refresh и логом. Здесь один путь: Bearer + cookie, общий таймаут, один
// refresh по 401, запись в `mbh:api-log` и код ошибки вместо `null`.

/** Общий таймаут потока: PDF и сканы весят больше JSON-ответа. */
export const BLOB_TIMEOUT_MS = 30_000;

export type FetchBlobOptions = {
  signal?: AbortSignal;
  /** Таймаут на одну попытку (по умолчанию `BLOB_TIMEOUT_MS`). */
  timeoutMs?: number;
  headers?: Record<string, string>;
  /** `default` — разрешить HTTP-кэш браузера (неизменяемые картинки). */
  cache?: RequestCache;
};

export type FetchBlobResult =
  | { ok: true; blob: Blob; contentType: string; status: number }
  | { ok: false; status: number; code: string };

function logBlobResponse(path: string, res: Response, startedAt: number, kind: string) {
  if (typeof window === "undefined") return;
  const safePath = path.split("?")[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ":id");
  const entry = {
    at: Date.now(), method: "GET", path: safePath, status: res.status,
    durationMs: Date.now() - startedAt, source: res.headers.get("x-mbh-api-source") || "unknown",
    requestId: res.headers.get("x-request-id") || "",
    fallback: res.headers.get("x-mbh-transport-fallback") === "true",
    ok: res.ok, kind,
  };
  try {
    const key = "mbh:api-log-buffer";
    const prior = JSON.parse(sessionStorage.getItem(key) || "[]");
    sessionStorage.setItem(key, JSON.stringify([entry, ...(Array.isArray(prior) ? prior : [])].slice(0, 1000)));
  } catch {}
  window.dispatchEvent(new CustomEvent("mbh:api-log", { detail: entry }));
}

/** HTTP-код ошибки потока по статусу — тот же словарь, что у api(). */
function blobErrorCode(status: number): string {
  if (status === 401) return "UNAUTHORIZED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404 || status === 410) return "NOT_FOUND";
  if (status === 422) return "VALIDATION_ERROR";
  if (status === 429) return "RATE_LIMITED";
  if (status >= 500) return "UPSTREAM";
  return "BAD_RESPONSE";
}

async function blobRequest(
  path: string,
  token: string | null,
  options: FetchBlobOptions,
): Promise<{ res: Response; startedAt: number }> {
  const headers: Record<string, string> = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const controller = new AbortController();
  const caller = options.signal;
  const abortFromCaller = () => controller.abort();
  if (caller) {
    if (caller.aborted) controller.abort();
    else caller.addEventListener("abort", abortFromCaller, { once: true });
  }
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? BLOB_TIMEOUT_MS);
  const startedAt = Date.now();
  try {
    const res = await fetch(`${API_URL}${path.startsWith("/") ? path : `/${path}`}`, {
      headers,
      credentials: "same-origin",
      cache: options.cache ?? "no-store",
      signal: controller.signal,
    });
    return { res, startedAt };
  } catch (error) {
    // Различаем «пользователь ушёл» и «сервер молчит»: первый — не ошибка,
    // второй даёт TIMEOUT и повтор разрешён.
    const tagged = error as Error & { code?: string };
    if (caller?.aborted) tagged.code = "ABORTED";
    else if (controller.signal.aborted) tagged.code = "TIMEOUT";
    throw tagged;
  } finally {
    clearTimeout(timeout);
    if (caller) caller.removeEventListener("abort", abortFromCaller);
  }
}

/**
 * Скачать поток с авторизацией: PDF, изображение, CSV.
 *
 * Контракт намеренно не бросает: вызывающий получает либо `blob`, либо код
 * (`UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `TIMEOUT`, `NETWORK`). Пустой
 * поток — не успех: вьюер покажет «файл недоступен», а не пустой экран.
 */
export async function fetchBlob(path: string, options: FetchBlobOptions = {}): Promise<FetchBlobResult> {
  let token = getAccessToken();
  let lastStatus = 0;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    // Повтор после refresh идёт с обходом кэша: иначе браузер вернёт тот же 401.
    const target = attempt === 0 ? path : `${path}${path.includes("?") ? "&" : "?"}retry=${attempt}-${Date.now()}`;
    try {
      const { res, startedAt } = await blobRequest(target, token, options);
      lastStatus = res.status;
      logBlobResponse(path, res, startedAt, "blob_response");
      if (res.status === 401 && attempt === 0) {
        const refreshed = await refreshAccessToken();
        if (refreshed) {
          token = refreshed;
          continue;
        }
      }
      if (!res.ok) return { ok: false, status: res.status, code: blobErrorCode(res.status) };
      const blob = await res.blob();
      if (!blob.size) return { ok: false, status: res.status, code: "BAD_RESPONSE" };
      return { ok: true, blob, contentType: res.headers.get("content-type") || blob.type || "application/octet-stream", status: res.status };
    } catch (error) {
      const code = String((error as { code?: string } | null)?.code || "");
      if (code === "ABORTED" || options.signal?.aborted) return { ok: false, status: 0, code: "ABORTED" };
      // Сетевой сбой и таймаут — по одной повторной попытке: у потока нет
      // общего withRetry, а обрыв на 3G чаще разовый, чем устойчивый.
      if (attempt === 0) continue;
      return { ok: false, status: 0, code: code === "TIMEOUT" ? "TIMEOUT" : "NETWORK" };
    }
  }
  return { ok: false, status: lastStatus, code: blobErrorCode(lastStatus) };
}
