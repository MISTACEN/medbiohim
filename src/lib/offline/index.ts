/**
 * Офлайн-записи: попытка отправить сразу, при отсутствии сети — в очередь.
 *
 * Ответ сервера — единственный источник проверки (`is_correct` считает RPC),
 * поэтому офлайн мы не пытаемся угадать правильность: ответ уходит в очередь и
 * проверяется, когда сеть вернётся. `client_id` делает повтор идемпотентным.
 */
// Импорт из `api/client` напрямую: баррель `@/lib/api` тянет `content.ts`,
// который сам использует очередь — через баррель получился бы цикл.
import { api } from "@/lib/api/client";
import type { ApiResult } from "@/lib/api/types";
import { isTemporaryFailure } from "@/lib/retry";
import { createIndexedDbStore } from "./db";
import { createOutbox, newClientId, type FlushReport, type OutboxItem } from "./queue";

const store = createIndexedDbStore();
const outbox = store ? createOutbox(store) : null;

export const outboxAvailable = Boolean(outbox);

/** Ответ, отложенный в очередь: `{ queued: true }` вместо данных сервера. */
export function isQueuedResponse(value: unknown): boolean {
  return Boolean(
    value && typeof value === "object" && (value as { queued?: boolean }).queued === true,
  );
}

export async function submitOrQueue<T>(
  path: string,
  payload: Record<string, unknown>,
): Promise<ApiResult<T>> {
  const body = JSON.stringify({
    ...payload,
    origin: "user",
    client_id: payload.client_id ?? newClientId(),
  });
  const result = await api<T>(path, { method: "POST", body });
  if (result.ok || !outbox) return result;
  // Ошибки валидации и авторизации повторять бессмысленно — отдаём как есть.
  if (!isTemporaryFailure(result.error.code)) return result;

  try {
    await outbox.enqueue(path, payload);
  } catch {
    return result;
  }
  // Новая запись в очереди — прежний отказ сервера больше не «текущее» состояние.
  lastResult = null;
  notifyOutbox();
  return { ok: true, data: { queued: true } as unknown as T, requestId: "offline" };
}

/**
 * Наблюдение за очередью для индикатора синхронизации: слушатель зовут при
 * постановке в очередь, старте и конце отправки. Без аргументов — снимок
 * читается через `pendingWrites()`, `isFlushing()` и `lastSyncResult()`.
 */
export type SyncResult = "ok" | "conflict" | "error";

let lastResult: SyncResult | null = null;
const syncListeners = new Set<() => void>();

export function subscribeOutbox(listener: () => void): () => void {
  syncListeners.add(listener);
  return () => {
    syncListeners.delete(listener);
  };
}

function notifyOutbox(): void {
  for (const listener of syncListeners) {
    // Сломанный слушатель не должен ронять отправку очереди.
    try {
      listener();
    } catch {
      /* ignore */
    }
  }
}

export function lastSyncResult(): SyncResult | null {
  return lastResult;
}

export function isFlushing(): boolean {
  return flushing !== null;
}

let flushing: Promise<FlushReport> | null = null;

/** Отправляет очередь по порядку; параллельные вызовы переиспользуют один прогон. */
export function flushOutbox(): Promise<FlushReport> {
  if (!outbox) return Promise.resolve({ sent: 0, dropped: 0, pending: 0 });
  if (flushing) return flushing;

  // Новая попытка снимает прошлый отказ: пока идёт отправка, состояние — «отправляется».
  lastResult = null;
  flushing = outbox
    .flush(async (item: OutboxItem) => {
      const result = await api(item.path, { method: item.method, body: item.body });
      if (result.ok) return { ok: true as const };
      return { ok: false as const, retryable: isTemporaryFailure(result.error.code) };
    })
    // Хранилище легло (например, IndexedDB недоступна в рантайме) — очередь
    // деградирует до «нет очереди», а не роняет страницу unhandled rejection.
    .catch(() => ({ sent: 0, dropped: 0, pending: 0 }))
    .then((report) => {
      // Окончательный отказ сервера (запись снята) — честная «ошибка», а не «синхронизировано».
      if (report.dropped > 0) lastResult = "error";
      else if (report.pending === 0) lastResult = "ok";
      else lastResult = null;
      return report;
    })
    .finally(() => {
      flushing = null;
      notifyOutbox();
    });

  notifyOutbox();
  return flushing;
}

export async function pendingWrites(): Promise<number> {
  if (!outbox) return 0;
  try {
    return await outbox.pending();
  } catch {
    return 0;
  }
}
