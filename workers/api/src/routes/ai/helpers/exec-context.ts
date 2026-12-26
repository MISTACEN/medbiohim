/**
 * Безопасный доступ к ExecutionContext запроса Hono (в тестах и вне worker —
 * undefined). Отдельный лёгкий модуль, чтобы маршруты вроде breakdown.ts не
 * тянули весь barrel `./helpers` (lecture-корпус и т.п.) ради двух строк.
 */
export function requestExecutionContext(c: unknown): ExecutionContext | undefined {
  try {
    const ctx = (c as { executionCtx?: ExecutionContext } | null | undefined)?.executionCtx;
    return ctx && typeof ctx.waitUntil === "function" ? ctx : undefined;
  } catch {
    return undefined;
  }
}
