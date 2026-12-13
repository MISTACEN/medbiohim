"use client";

/**
 * Значок «N ответов ждут сети» и автоматическая отправка очереди.
 *
 * Живёт в оболочке, чтобы очередь не зависела от того, на какой странице
 * студент: ответ, сохранённый в тесте, уходит сразу после восстановления
 * связи — даже если он уже ушёл с экрана попытки.
 */
import { useEffect, useState } from "react";
import { CloudOff } from "lucide-react";
import { flushAnswers, onQueueChange, queuedAnswers } from "@/lib/offline-answers";
import { bottomNavClearance } from "@/lib/bottomNav";

export function OfflineAnswersBadge() {
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const sync = () => setCount(queuedAnswers().length);
    sync();
    const unsubscribe = onQueueChange(sync);

    const flush = async () => {
      if (!queuedAnswers().length) return;
      setBusy(true);
      await flushAnswers();
      setBusy(false);
      sync();
    };
    const onOnline = () => void flush();
    window.addEventListener("online", onOnline);
    if (navigator.onLine) void flush();
    return () => {
      unsubscribe();
      window.removeEventListener("online", onOnline);
    };
  }, []);

  if (!count) return null;

  return (
    <button
      type="button"
      onClick={() => void flushAnswers().then((sent) => setCount(queuedAnswers().length))}
      data-testid="offline-answers"
      role="status"
      aria-live="polite"
      className="fixed left-3 z-30 inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 text-xs font-semibold text-[var(--status-warn-fg)] shadow-lg"
      style={{ bottom: `calc(${bottomNavClearance(0)}px + 12px)` }}
      title="Ответы сохранены на устройстве и уйдут при восстановлении связи"
    >
      <CloudOff className="h-4 w-4" aria-hidden />
      {busy ? "Отправляю…" : `${count} ${count === 1 ? "ответ ждёт" : "ответов ждут"} сети`}
    </button>
  );
}
