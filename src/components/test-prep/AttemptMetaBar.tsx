"use client";

/**
 * Шапка попытки: вариант, лимит времени и обратный отсчёт (Ф9-15).
 *
 * Раньше номер варианта терялся: конструктор писал его только в описание
 * теста, и «вариант 2 из 3» нельзя было ни показать, ни связать с
 * результатом. Время тоже не было видно, хотя сервер закрывает попытку по
 * `started_at + time_limit_sec`.
 *
 * Отсчёт только показывает и один раз зовёт `finish()`: решение о том, что
 * попытка закрыта, принимает сервер.
 */
import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import type { TestMeta } from "./useAttemptRunner";

function mmss(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function AttemptMetaBar({ meta, onExpire }: { meta: TestMeta | null; onExpire: () => void }) {
  const [left, setLeft] = useState<number | null>(null);
  const deadline = meta?.startedAt && meta?.timeLimitSec
    ? Date.parse(meta.startedAt) + meta.timeLimitSec * 1000
    : null;

  useEffect(() => {
    if (deadline == null) { setLeft(null); return; }
    const tick = () => {
      const remaining = Math.max(0, Math.floor((deadline - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0) onExpire();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [deadline, onExpire]);

  const variant = meta?.variantNumber ? `Вариант ${meta.variantNumber}${meta.variantTotal ? ` из ${meta.variantTotal}` : ""}` : null;
  const limit = meta?.timeLimitSec ? `лимит ${Math.round(meta.timeLimitSec / 60)} мин` : null;
  if (!variant && !limit) return null;

  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs" data-testid="attempt-meta">
      {variant && <span className="rounded-full bg-[var(--background)] px-2 py-0.5 font-bold text-[var(--muted)]">{variant}</span>}
      {limit && <span className="rounded-full bg-[var(--background)] px-2 py-0.5 font-semibold text-[var(--muted)]">{limit}</span>}
      {left != null && (
        <span
          className={
            "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-bold tabular-nums " +
            (left <= 60 ? "bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]" : "bg-[var(--background)] text-[var(--muted)]")
          }
          data-testid="attempt-countdown"
        >
          <Clock className="h-3.5 w-3.5" /> {mmss(left)}
        </span>
      )}
    </div>
  );
}
