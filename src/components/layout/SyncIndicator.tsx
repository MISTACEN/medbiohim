"use client";

/**
 * Индикатор синхронизации в шапке (OS-STORAGE-SYNC, §20.2).
 *
 * Шесть состояний очереди офлайн-записей: иконка + `aria-label`/`title`,
 * счётчик «не отправлено: N» и панель по клику с тем же честным статусом.
 * Цвета — только токены темы (`--status-*`, `--card`, `--border`).
 */
import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  HardDrive,
  RefreshCw,
  type LucideIcon,
} from "lucide-react";
import { useSyncStatus } from "@/lib/offline/use-sync-status";
import { SYNC_STATE_LABELS, syncAriaLabel, type SyncState } from "@/lib/offline/status";

const STATE_ICON: Record<SyncState, LucideIcon> = {
  synced: CheckCircle2,
  saved_local: HardDrive,
  sending: RefreshCw,
  waiting_network: CloudOff,
  conflict: AlertTriangle,
  error: AlertTriangle,
};

const STATE_COLOR: Record<SyncState, string> = {
  synced: "var(--status-ok-fg)",
  saved_local: "var(--status-info-fg)",
  sending: "var(--status-pending-fg)",
  waiting_network: "var(--status-warn-fg)",
  conflict: "var(--status-warn-fg)",
  error: "var(--status-critical-fg)",
};

export function SyncIndicator() {
  const { state, pending } = useSyncStatus();
  const [open, setOpen] = useState(false);
  const label = syncAriaLabel(state, pending);
  const Icon = STATE_ICON[state];

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        data-testid="sync-indicator"
        data-sync-state={state}
        aria-label={label}
        aria-expanded={open}
        title={label}
        className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-full p-2 transition hover:opacity-80"
        style={{ color: STATE_COLOR[state] }}
      >
        <Icon
          className={state === "sending" ? "h-5 w-5 animate-spin" : "h-5 w-5"}
          aria-hidden="true"
        />
        {pending > 0 && (
          <span
            data-testid="sync-pending-count"
            className="absolute right-0 top-0 inline-flex min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold leading-4"
            style={{ background: STATE_COLOR[state], color: "var(--status-solid-ink)" }}
            aria-hidden="true"
          >
            {pending > 99 ? "99+" : pending}
          </span>
        )}
      </button>
      {open && (
        <div
          role="status"
          aria-live="polite"
          className="absolute right-0 top-12 z-50 w-64 rounded-2xl border bg-[var(--card)] p-3 text-xs shadow-xl"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="font-semibold" style={{ color: "var(--text)" }}>
            {SYNC_STATE_LABELS[state]}
          </div>
          <div className="mt-1" style={{ color: "var(--muted)" }}>
            {pending > 0 ? `Не отправлено: ${pending}` : "Очередь пуста"}
          </div>
        </div>
      )}
    </div>
  );
}
