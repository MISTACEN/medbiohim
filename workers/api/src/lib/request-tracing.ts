/**
 * REL-001: структурный лог запроса Worker для дашбордов (error rate, p95/p99,
 * storage failure, AI provider failure/cost, catalog query health).
 *
 * Одна JSON-строка на запрос: route (шаблон Hono, не сырой URL), method,
 * status, duration_ms, error_code, request_id. Query string, тело запроса,
 * заголовки Authorization/Cookie и тексты ошибок сюда не попадают.
 */
import type { MiddlewareHandler } from "hono";
import { normalizeRequestId } from "./response";

type RequestLog = {
  event: "http_request";
  request_id: string;
  method: string;
  route: string;
  status: number;
  duration_ms: number;
  error_code: string | null;
};

async function errorCodeFromResponse(res: Response | undefined): Promise<string | null> {
  if (!res || res.status < 400) return null;
  const type = res.headers.get("content-type") || "";
  if (!type.includes("application/json")) return null;
  try {
    const body: any = await res.clone().json();
    return typeof body?.error?.code === "string" ? body.error.code : null;
  } catch {
    return null;
  }
}

export function requestTracing(): MiddlewareHandler {
  return async (c, next) => {
    const rid = normalizeRequestId(c.req.header("x-request-id"));
    c.header("x-request-id", rid);
    const started = Date.now();
    let thrown: unknown = null;
    try {
      await next();
    } catch (err) {
      thrown = err;
      throw err;
    } finally {
      // Единый id на всём пути: даже raw-Response маршруты, выставившие свой
      // x-request-id, получают нормализованный trace id, совпадающий с логом.
      if (c.res) c.res.headers.set("x-request-id", rid);
      const status = c.res?.status ?? (thrown ? 500 : 0);
      const errorCode = thrown ? "INTERNAL" : await errorCodeFromResponse(c.res);
      const route = (c.req as any).routePath || new URL(c.req.url).pathname;
      const line: RequestLog = {
        event: "http_request",
        request_id: rid,
        method: c.req.method,
        route: String(route || "").slice(0, 200),
        status,
        duration_ms: Math.max(0, Date.now() - started),
        error_code: errorCode,
      };
      console.log(JSON.stringify(line));
    }
  };
}
