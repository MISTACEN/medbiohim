/**
 * Мониторинг ошибок API (стр. 128 списка).
 *
 * Сейчас ошибки видны только в `wrangler tail` (console.error в app.onError)
 * и исчезают: ни таблицы, ни агрегатов, ни ответа на вопрос «какой маршрут
 * ломается чаще всех». Здесь — дешёвая fire-and-forget запись в таблицу
 * `api_error_log`: телеметрия не имеет права ломать ответ студенту.
 *
 * Схема (database/migrations/20261217130000_api_error_log.sql):
 *   route, method, status, code, request_id, message, created_at.
 *
 * Принципы (как в src/lib/ai/events… ai-events.ts и activity.ts):
 *  1. Никогда не бросает: ошибка логирования не перекрывает исходную ошибку.
 *  2. Без service_role (или без базы) — тихий отказ, воркер продолжает работать.
 *  3. PII не пишем: только маршрут, статус, код и урезанное сообщение.
 */

import type { Env } from "../env";

export type ApiErrorEvent = {
  route: string;
  method: string;
  status: number;
  code: string;
  requestId?: string | null;
  message?: string | null;
};

/** Клиент минимально типизирован: тесты подменяют его без Supabase. */
export type ApiErrorLogClient = {
  from: (table: string) => {
    insert: (row: Record<string, unknown>) => PromiseLike<{ error: { message?: string } | null }>;
  };
};

/** Маршрут в лог: без query и без id-сегментов — они не дают агрегироваться. */
export function normalizeErrorRoute(route: string, maxSegments = 6): string {
  const clean = String(route ?? "").split("?")[0]!.replace(/\/+$/, "");
  if (!clean || clean === "/") return "/";
  const segments = clean.split("/").filter(Boolean).slice(0, maxSegments);
  return "/" + segments.map((segment) => (/^[0-9a-f-]{16,}$/i.test(segment) ? ":id" : segment)).join("/");
}

/** Сообщение об ошибке: одна строка, без переводов строки, до 300 символов. */
export function normalizeErrorMessage(message: unknown): string | null {
  if (message === null || message === undefined) return null;
  const text = String(message)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
  return text || null;
}

export const API_ERROR_LOG_TABLE = "api_error_log";

/**
 * Запись события. Никогда не бросает и никогда не ждёт дольше записи:
 * вызыватель не должен платить за телеметрию своим таймаутом.
 */
export async function logApiError(
  db: ApiErrorLogClient | null | undefined,
  event: ApiErrorEvent,
): Promise<boolean> {
  if (!db || !event || !event.route || !event.method || !Number.isFinite(event.status)) return false;
  const code = normalizeErrorMessage(event.code) || "UNKNOWN";
  try {
    const { error } = await db.from(API_ERROR_LOG_TABLE).insert({
      route: normalizeErrorRoute(event.route),
      method: String(event.method).toUpperCase().slice(0, 8),
      status: Math.trunc(event.status),
      code,
      request_id: event.requestId ? String(event.requestId).slice(0, 32) : null,
      message: normalizeErrorMessage(event.message),
    });
    if (error) {
      console.warn("[api-error-log:write]", error.message || error);
      return false;
    }
    return true;
  } catch (error) {
    console.warn("[api-error-log:write]", error instanceof Error ? error.message : "unavailable");
    return false;
  }
}

export type ApiErrorSummaryRow = {
  route?: string | null;
  method?: string | null;
  status?: number | null;
  code?: string | null;
  count?: number | null;
};

/**
 * Чистая агрегация «какой маршрут ломается чаще всех» — работает без базы,
 * поэтому проверяется тестом и переиспользуется админ-отчётом.
 */
export function summarizeApiErrors(
  rows: readonly ApiErrorSummaryRow[] | null | undefined,
  limit = 10,
): Array<{ route: string; method: string; status: number; code: string; count: number }> {
  const counts = new Map<string, { route: string; method: string; status: number; code: string; count: number }>();
  for (const row of rows ?? []) {
    const route = normalizeErrorRoute(String(row?.route ?? ""));
    const method = String(row?.method ?? "GET").toUpperCase();
    const status = Number.isFinite(Number(row?.status)) ? Math.trunc(Number(row?.status)) : 0;
    const code = String(row?.code ?? "UNKNOWN");
    const key = `${method} ${route} ${status} ${code}`;
    const current = counts.get(key);
    if (current) current.count += 1;
    else counts.set(key, { route, method, status, code, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, Math.max(1, Math.trunc(limit) || 10));
}
