/**
 * Общие обёртки над `cached()` для маршрутов воркера:
 * - `cachedValue` — произвольное значение (store = Redis, фон через waitUntil);
 * - `cachedJsonReply` — JSON-ответ: кэшируем только 200, не-200 (403/404/503)
 *   возвращаем как есть и в кэш не кладём; из кэша подставляем свежий requestId.
 */
import { cached, type CachePolicyName } from "./cache";
import { getRedis } from "./redis";

export type CachedJsonReply = { status: number; body: any };

/** Ответ маршрута, который нельзя класть в кэш. */
class NonCacheableReply extends Error {
  reply: CachedJsonReply;
  constructor(reply: CachedJsonReply) {
    super("response is not cacheable");
    this.reply = reply;
  }
}

/** `waitUntil` есть только в реальном Worker; в тестах контекста нет. */
function waitUntilOf(c: any): ((task: Promise<unknown>) => void) | undefined {
  try {
    return (task) => c.executionCtx.waitUntil(task);
  } catch {
    return undefined;
  }
}

/** Кэш произвольного значения: свежее — из кэша, устаревшее — сразу + фон. */
export function cachedValue<T>(
  c: any,
  policy: CachePolicyName,
  parts: Record<string, unknown>,
  loader: () => Promise<T>,
): Promise<T> {
  return cached<T>(policy, parts, loader, { store: getRedis(c.env), waitUntil: waitUntilOf(c) });
}

/** Кэширует только 200-JSON; не-200 возвращается без записи в кэш. */
export async function cachedJsonReply(
  c: any,
  policy: CachePolicyName,
  parts: Record<string, unknown>,
  loader: () => Promise<Response>,
  rid: string,
): Promise<CachedJsonReply> {
  try {
    const payload = await cached<{ body: any }>(policy, parts, async () => {
      const response = await loader();
      const body = await response.json();
      if (response.status !== 200) throw new NonCacheableReply({ status: response.status, body });
      return { body };
    }, { store: getRedis(c.env), waitUntil: waitUntilOf(c) });
    // Конверт ok(): { ok, data, requestId }; из кэша приходит старый rid —
    // подставляем id текущего запроса.
    return { status: 200, body: { ...(payload?.body || {}), requestId: rid } };
  } catch (error) {
    if (error instanceof NonCacheableReply) return error.reply;
    throw error;
  }
}
