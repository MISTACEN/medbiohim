"use client";

/**
 * Хук состояния синхронизации для индикатора (OS-STORAGE-SYNC, §20.2).
 *
 * Слушает `online`/`offline`, постановку в очередь и старт/конец отправки,
 * а правило выбора состояния отдаёт чистой `deriveSyncState`.
 */
import { useEffect, useState } from "react";
import {
  flushOutbox,
  isFlushing,
  lastSyncResult,
  outboxAvailable,
  pendingWrites,
  subscribeOutbox,
} from "./index";
import { deriveSyncState, type LastSendResult, type SyncState } from "./status";

export type SyncStatusSnapshot = {
  state: SyncState;
  pending: number;
  online: boolean;
};

export function useSyncStatus(): SyncStatusSnapshot {
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(true);
  const [sending, setSending] = useState(false);
  const [lastSend, setLastSend] = useState<LastSendResult>(null);

  useEffect(() => {
    let alive = true;

    const refresh = () => {
      if (!outboxAvailable) {
        setPending(0);
        setSending(false);
        setLastSend(null);
        return;
      }
      void pendingWrites().then((count) => {
        if (!alive) return;
        setPending(count);
        setSending(isFlushing());
        setLastSend(lastSyncResult());
      });
    };

    const browserOnline = typeof navigator === "undefined" ? true : navigator.onLine;
    setOnline(browserOnline);
    refresh();

    const unsubscribe = subscribeOutbox(refresh);
    const flushNow = () => {
      if (!outboxAvailable) return;
      void flushOutbox().then(refresh);
    };

    const handleOnline = () => {
      setOnline(true);
      flushNow();
      refresh();
    };
    const handleOffline = () => setOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    // Догруженная после перезагрузки очередь уходит сразу, если сеть есть.
    if (browserOnline) flushNow();

    return () => {
      alive = false;
      unsubscribe();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return {
    state: deriveSyncState({ online, pending, sending, lastSend }),
    pending,
    online,
  };
}
