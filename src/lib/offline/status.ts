/**
 * Состояние синхронизации офлайн-очереди (OS-STORAGE-SYNC, §20.2).
 *
 * Чистая функция без IndexedDB, сети и React: вход — то, что знает оболочка
 * (`navigator.onLine`, размер outbox, идёт ли отправка, чем кончилась прошлая),
 * выход — одно из шести состояний индикатора. Так правила проверяются обычным
 * тестом, а не браузером.
 *
 * Шесть состояний из §20.2:
 *  - `saved_local`      — сохранено на устройстве (очередь есть, отправка ещё не шла,
 *                         либо сети нет и ждать нечего);
 *  - `sending`          — отправляется прямо сейчас;
 *  - `synced`           — синхронизировано, очередь пуста;
 *  - `conflict`         — конфликт версий (сервер ответил 409 и не перезаписал);
 *  - `waiting_network`  — ждёт подключения (сети нет, в очереди есть записи);
 *  - `error`            — ошибка синхронизации (сервер окончательно отклонил запись).
 */

export type SyncState =
  | "saved_local"
  | "sending"
  | "synced"
  | "conflict"
  | "waiting_network"
  | "error";

/** Итог последней отправки очереди: `null` — отправки ещё не было. */
export type LastSendResult = "ok" | "conflict" | "error" | null;

export type SyncStatusInput = {
  online: boolean;
  /** Сколько записей лежит в outbox. */
  pending: number;
  /** Идёт ли прямо сейчас отправка очереди. */
  sending?: boolean;
  /** Чем закончилась предыдущая отправка. */
  lastSend?: LastSendResult;
};

export const SYNC_STATES: readonly SyncState[] = [
  "synced",
  "saved_local",
  "sending",
  "waiting_network",
  "conflict",
  "error",
];

export const SYNC_STATE_LABELS: Record<SyncState, string> = {
  synced: "Синхронизировано",
  saved_local: "Сохранено на устройстве",
  sending: "Отправляется…",
  waiting_network: "Ждёт подключения к сети",
  conflict: "Конфликт версий",
  error: "Ошибка синхронизации",
};

/** Порядок важен: отказ сервера честнее показать, чем «идёт отправка»/«сохранено». */
export function deriveSyncState({
  online,
  pending,
  sending = false,
  lastSend = null,
}: SyncStatusInput): SyncState {
  if (lastSend === "conflict") return "conflict";
  if (lastSend === "error") return "error";
  if (sending) return "sending";
  if (!online) return pending > 0 ? "waiting_network" : "saved_local";
  if (pending > 0) return "saved_local";
  return "synced";
}

/** Подпись для `aria-label`/`title`: состояние и, если есть, счётчик «не отправлено». */
export function syncAriaLabel(state: SyncState, pending = 0): string {
  const base = `Синхронизация: ${SYNC_STATE_LABELS[state]}`;
  return pending > 0 ? `${base}, не отправлено: ${pending}` : base;
}
