/**
 * Screen Wake Lock на время звонка: экран не гаснет, пока студент слушает
 * ответ. Нет API (Firefox/Safari старых версий) — молча продолжаем.
 */

export type WakeLockSentinelLike = {
  released?: boolean;
  release?: () => Promise<void>;
  addEventListener?: (type: "release", listener: () => void) => void;
  removeEventListener?: (type: "release", listener: () => void) => void;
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

export type WakeLockController = {
  /** Перевыдать блокировку, если её нет или браузер её уже снял. */
  ensure: () => Promise<void>;
  /** Снять блокировку и слушатели (stop/unmount). */
  stop: () => Promise<void>;
};

/**
 * Держит Wake Lock живым весь звонок: `ensure()` берёт блокировку, следит за
 * `release` sentinel и `visibilitychange`, а `stop()` всё снимает. Повторный
 * `ensure()` при живой блокировке ничего не делает — лишнего запроса не будет.
 *
 * Браузер снимает sentinel в фоне (`visibilitychange` → hidden) — раньше звонок
 * продолжался на погасшем экране. Теперь на `release` и на возврат вкладки в
 * видимое состояние блокировка берётся заново.
 */
export function createWakeLock(): WakeLockController {
  let sentinel: WakeLockSentinelLike | null = null;
  let stopped = false;
  let onRelease: (() => void) | null = null;

  const detach = () => {
    const current = sentinel;
    if (current && onRelease && typeof current.removeEventListener === "function") {
      try {
        current.removeEventListener("release", onRelease);
      } catch {
        /* сателлит уже снят */
      }
    }
    onRelease = null;
  };

  async function ensure(): Promise<void> {
    if (stopped) return;
    // Блокировка держится (браузер её не снимал) — второй запрос не нужен.
    if (sentinel && sentinel.released !== true) return;
    detach();
    const next = await acquireWakeLock();
    if (stopped) {
      await releaseWakeLock(next);
      return;
    }
    sentinel = next;
    if (next && typeof next.addEventListener === "function") {
      onRelease = () => {
        // Браузер снял sentinel (например, фоновый режим) — берём снова.
        if (!stopped) void ensure();
      };
      try {
        next.addEventListener("release", onRelease);
      } catch {
        onRelease = null;
      }
    }
  }

  const onVisibility = () => {
    if (stopped) return;
    if (typeof document === "undefined" || document.visibilityState === "visible") void ensure();
  };

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", onVisibility);
  }
  void ensure();

  return {
    ensure,
    async stop() {
      stopped = true;
      if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
      detach();
      const current = sentinel;
      sentinel = null;
      await releaseWakeLock(current);
    },
  };
}
