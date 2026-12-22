/**
 * Офлайн-записи: попытка отправить сразу, при отсутствии сети — в очередь.
 *
 * Ответ сервера — единственный источник проверки (`is_correct` считает RPC),
 * поэтому офлайн мы не пытаемся угадать правильность: ответ уходит в очередь и
 * проверяется, когда сеть вернётся. `client_id` делает повтор идемпотентным.
 *
 * Конфликт версий (OS-STORAGE-SYNC-2, OS-114): если сервер ответил
 * `409 VERSION_CONFLICT`, запись не снимается и не крутится в повторе — она
 * ждёт решения пользователя (`listConflicts`, `resolveConflictKeepLocal`,
 * `resolveConflictKeepServer`, `resolveConflictKeepBoth`). Чистые правила
 * разрешения — в `./conflict.ts`.
 */
// Импорт из `api/client` напрямую: баррель `@/lib/api` тянет `content.ts`,
// который сам использует очередь — через баррель получился бы цикл.
import { api } from "@/lib/api/client";
import type { ApiResult } from "@/lib/api/types";
import { isTemporaryFailure } from "@/lib/retry";
import {
  buildKeepBothRecord,
  buildKeepLocalRetry,
  conflictCurrentFrom,
  isConflictCode,
} from "./conflict";
import { createIndexedDbStore } from "./db";
import { createOutbox, newClientId, type ConflictCurrent, type FlushReport, type OutboxItem } from "./queue";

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
 * постановке в очередь, старте и конце отправки, разрешении конфликта. Без
 * аргументов — снимок читается через `pendingWrites()`, `isFlushing()` и
 * `lastSyncResult()`.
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
const EMPTY_REPORT: FlushReport = { sent: 0, dropped: 0, pending: 0, conflicts: 0 };

/** Отправляет очередь по порядку; параллельные вызовы переиспользуют один прогон. */
export function flushOutbox(): Promise<FlushReport> {
  if (!outbox) return Promise.resolve(EMPTY_REPORT);
  if (flushing) return flushing;

  // Новая попытка снимает прошлый отказ: пока идёт отправка, состояние — «отправляется».
  lastResult = null;
  flushing = outbox
    .flush(async (item: OutboxItem) => {
      const result = await api(item.path, {
        method: item.method,
        body: item.body,
        headers: item.if_match ? { "If-Match": item.if_match } : undefined,
      });
      if (result.ok) return { ok: true as const };
      // 409 — конфликт версий: не временная ошибка и не окончательный отказ.
      if (isConflictCode(result.error.code)) {
        return {
          ok: false as const,
          retryable: false,
          conflict: true,
          current: conflictCurrentFrom(result.error.details),
        };
      }
      return { ok: false as const, retryable: isTemporaryFailure(result.error.code) };
    })
    // Хранилище легло (например, IndexedDB недоступна в рантайме) — очередь
    // деградирует до «нет очереди», а не роняет страницу unhandled rejection.
    .catch(() => EMPTY_REPORT)
    .then((report) => {
      // Неразрешённый конфликт — самое важное: он ждёт решения, а не повторится сам.
      if (report.conflicts > 0) lastResult = "conflict";
      // Окончательный отказ сервера (запись снята) — честная «ошибка», а не «синхронизировано».
      else if (report.dropped > 0) lastResult = "error";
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

/** Записи очереди, ждущие решения по конфликту версий (409). */
export async function listConflicts(): Promise<OutboxItem[]> {
  if (!outbox) return [];
  try {
    return await outbox.conflicts();
  } catch {
    return [];
  }
}

/** Принятая серверная версия: помним, что локальную запись сознательно не отправили. */
export type AcceptedServerVersion = {
  path: string;
  at: string;
  /** Версия, которая осталась на сервере (из 409). */
  current: ConflictCurrent;
};

const acceptedServer: AcceptedServerVersion[] = [];

/** Журнал решений «оставить серверную» за сессию (сама запись уже удалена из outbox). */
export function acceptedServerVersions(): readonly AcceptedServerVersion[] {
  return acceptedServer;
}

/** Текущее состояние очереди после решения: конфликт остался / очередь пуста / ждёт. */
async function settle(): Promise<void> {
  if (!outbox) return;
  try {
    const rest = await outbox.conflicts();
    if (rest.length > 0) lastResult = "conflict";
    else lastResult = (await outbox.pending()) === 0 ? "ok" : null;
  } catch {
    /* хранилище недоступно — оставляем как есть */
  }
  notifyOutbox();
}

/**
 * «Оставить серверную»: локальная запись снимается с очереди, серверная версия
 * остаётся; решение запоминается в `acceptedServerVersions()`.
 */
export async function resolveConflictKeepServer(id: number): Promise<boolean> {
  if (!outbox) return false;
  try {
    const item = await outbox.discard(id);
    if (!item) return false;
    acceptedServer.push({
      path: item.path,
      at: new Date().toISOString(),
      current: item.conflict_current ?? null,
    });
    await settle();
    return true;
  } catch {
    return false;
  }
}

/**
 * «Сохранить локальную»: запись остаётся на своём месте в очереди, получает
 * новый `client_id` и версию сервера как базу (`base_updated_at` + `If-Match`),
 * затем очередь отправляется сразу.
 */
export async function resolveConflictKeepLocal(id: number): Promise<boolean> {
  if (!outbox) return false;
  try {
    const item = await outbox.get(id);
    if (!item || !item.conflict) return false;
    await outbox.replace(buildKeepLocalRetry(item, item.conflict_current ?? null));
    notifyOutbox();
    await flushOutbox();
    return true;
  } catch {
    return false;
  }
}

/**
 * «Сохранить обе версии»: локальная версия добавляется новой записью (POST в
 * коллекцию, без id и ожидания версии), конфликтная PATCH-запись снимается,
 * очередь отправляется. Серверная версия остаётся — сервер создаёт вторую запись.
 */
export async function resolveConflictKeepBoth(id: number): Promise<OutboxItem | null> {
  if (!outbox) return null;
  try {
    const item = await outbox.get(id);
    if (!item || !item.conflict) return null;
    const created = await outbox.append(buildKeepBothRecord(item));
    await outbox.discard(id);
    notifyOutbox();
    await flushOutbox();
    return created;
  } catch {
    return null;
  }
}
