/**
 * Screen Wake Lock на время звонка: экран не гаснет, пока студент слушает
 * ответ. Нет API (Firefox/Safari старых версий) — молча продолжаем.
 */

export type WakeLockSentinelLike = {
  released?: boolean;
  release?: () => Promise<void>;
};

type WakeLockScope = {
  wakeLock?: { request?: (type: "screen") => Promise<WakeLockSentinelLike> };
};

/** Запросить блокировку экрана; null — API нет или запрос отклонён. */
export async function acquireWakeLock(): Promise<WakeLockSentinelLike | null> {
  if (typeof navigator === "undefined") return null;
  const api = (navigator as unknown as WakeLockScope).wakeLock;
  if (!api || typeof api.request !== "function") return null;
  try {
    return await api.request("screen");
  } catch {
    return null;
  }
}

/** Отпустить блокировку; ошибки (вкладка уже закрыта) не всплывают. */
export async function releaseWakeLock(sentinel: WakeLockSentinelLike | null): Promise<void> {
  if (!sentinel) return;
  try {
    await sentinel.release?.();
  } catch {
    /* блокировка уже снята */
  }
}
