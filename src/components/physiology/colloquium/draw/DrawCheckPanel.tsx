"use client";

import type { DrawCheckOutcome } from "./draw-check";

export type DrawCheckPanelProps = {
  checking: boolean;
  outcome: DrawCheckOutcome | null;
};

/** Результат ИИ-проверки: вердикт, распознанные (✓) и потерянные (✗) элементы. */
export default function DrawCheckPanel({ checking, outcome }: DrawCheckPanelProps) {
  return (
    <div aria-live="polite" className="space-y-2">
      {checking && (
        <p className="text-sm text-[var(--muted)]">ИИ сверяет рисунок с ожидаемыми элементами…</p>
      )}
      {outcome?.status === "unavailable" && (
        <p className="rounded-xl bg-[var(--status-neutral-bg)] p-3 text-sm text-[var(--status-neutral-fg)]">
          Проверка рисунка пока недоступна — попробуйте позже.
        </p>
      )}
      {outcome?.status === "error" && (
        <p
          role="alert"
          className="rounded-xl bg-[var(--status-critical-bg)] p-3 text-sm text-[var(--status-critical-fg)]"
        >
          {outcome.message}
        </p>
      )}
      {outcome?.status === "ok" && (
        <div className="space-y-2 rounded-xl border border-[var(--border)] p-3">
          <p className="font-semibold text-[var(--text)]">{outcome.result.verdict}</p>
          {outcome.result.items.length > 0 && (
            <ul className="space-y-1 text-sm">
              {outcome.result.items.map((item, index) => (
                <li key={`${item.label}-${index}`} data-found={item.found} className="flex gap-2">
                  <span
                    aria-hidden="true"
                    className={
                      item.found ? "text-[var(--status-ok-fg)]" : "text-[var(--status-critical-fg)]"
                    }
                  >
                    {item.found ? "✓" : "✗"}
                  </span>
                  <span className="text-[var(--text)]">
                    {item.label}
                    <span className="sr-only"> — {item.found ? "распознано" : "не найдено"}</span>
                    {item.comment ? (
                      <span className="block text-xs text-[var(--muted)]">{item.comment}</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {outcome.result.comment && (
            <p className="text-sm text-[var(--muted)]">{outcome.result.comment}</p>
          )}
        </div>
      )}
    </div>
  );
}
