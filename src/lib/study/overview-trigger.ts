/**
 * У-379: BFF `/api/v1/study/overview` включается только по триггерам.
 *
 * Узкий BFF (У-223) отдаёт академику, прогресс, SRS, лигу и активность одним
 * запросом, но он не бесплатный: сервер делает ~10 чтений БД за раз, а клиент
 * теряет точечные обновления отдельных эндпоинтов. Поэтому он не становится
 * единственным путём для всех, а включается, только если ПОСЛЕ шагов
 * T-01/T-02/T-06 (auth-gate, один источник academic/assignments, lazy ниже
 * сгиба) не помогло хотя бы одно из двух:
 *   — TTI на 3G всё ещё выше цели 2.5 с (та же цель, что у LCP в §47);
 *   — на холодном входе уходит больше 10 API-запросов (было 27, цель ≤ 8).
 * Если оба показателя в норме — страница остаётся на отдельных эндпоинтах.
 *
 * Модуль чистый: замеров внутри нет, на вход — уже снятые числа, на выходе —
 * решение и причина. Поэтому триггер проверяется без браузера и без прода.
 */

/** Цель TTI на 3G, мс: выше — BFF нужен. */
export const OVERVIEW_TTI_BUDGET_MS = 2500;
/** Сколько API-запросов на холодном входе ещё терпимо без BFF. */
export const OVERVIEW_REQUEST_THRESHOLD = 10;

export type OverviewTriggerInput = {
  /** TTI на 3G (мс) после T-01/T-02/T-06. `null`/undefined — не мерили. */
  ttiMs?: number | null;
  /** Число API-запросов на холодном входе без BFF. */
  requestCount?: number | null;
};

export type OverviewTriggerReason = "tti_over_budget" | "requests_over_threshold" | "within_budget";

export type OverviewTriggerDecision = {
  /** Включать ли BFF `/study/overview`. */
  use: boolean;
  reason: OverviewTriggerReason;
};

/**
 * Решение по триггеру. Порядок проверок важен: счётчик запросов известен точно
 * и сразу (его даёт статический разбор холодного входа), а TTI — замер, который
 * может отсутствовать. Поэтому «запросов больше 10» отвечает первым, и молчание
 * TTI (null) никогда не включает BFF само по себе.
 */
export function overviewTrigger(input: OverviewTriggerInput): OverviewTriggerDecision {
  const requests = typeof input.requestCount === "number" && Number.isFinite(input.requestCount)
    ? input.requestCount
    : 0;
  if (requests > OVERVIEW_REQUEST_THRESHOLD) return { use: true, reason: "requests_over_threshold" };
  const tti = typeof input.ttiMs === "number" && Number.isFinite(input.ttiMs) ? input.ttiMs : null;
  if (tti !== null && tti > OVERVIEW_TTI_BUDGET_MS) return { use: true, reason: "tti_over_budget" };
  return { use: false, reason: "within_budget" };
}

export type BootRequestSample = { url: string; method?: string };

/** Путь `/api/v1/...` из абсолютного или относительного URL; не API — null. */
function apiPath(url: string): string | null {
  if (!url) return null;
  let pathname: string;
  try {
    pathname = new URL(url, "https://medbiohim.local").pathname;
  } catch {
    return null;
  }
  const index = pathname.indexOf("/api/v1");
  if (index < 0) return null;
  const rest = pathname.slice(index);
  // `/api/v10/...` — не наш префикс.
  if (rest.length > 7 && rest[7] !== "/") return null;
  return rest.replace(/\/+$/, "") || "/";
}

/**
 * Считает API-запросы холодного входа для триггера: уникальные пары
 * «метод + путь /api/v1» (без query), без статики и preflight-OPTIONS.
 * Повтор одного и того же запроса (StrictMode, склейка кэшем, ретрай) — один
 * запрос: триггер говорит о поверхности страницы, а не о числе вызовов fetch.
 */
export function countBootRequests(samples: readonly BootRequestSample[]): number {
  const seen = new Set<string>();
  for (const sample of samples) {
    const method = String(sample?.method || "GET").toUpperCase();
    if (method === "OPTIONS" || method === "HEAD") continue;
    const path = apiPath(String(sample?.url || ""));
    if (!path) continue;
    seen.add(`${method} ${path}`);
  }
  return seen.size;
}
