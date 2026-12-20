"use client";

import { useId, useState } from "react";
import { UserPlus } from "lucide-react";

/** Список ID с вводом: личные получатели, соуправляющие, запреты. */
export function IdListEditor({
  title,
  hint,
  ids,
  inputLabel,
  placeholder,
  addLabel,
  max,
  busy,
  onAdd,
  onRemove,
  testId,
}: {
  title: string;
  hint?: string;
  ids: string[];
  inputLabel: string;
  placeholder: string;
  addLabel: string;
  max?: number;
  busy: boolean;
  onAdd: (raw: string) => Promise<void> | void;
  onRemove?: (userId: string) => Promise<void> | void;
  testId: string;
}) {
  const inputId = useId();
  const [value, setValue] = useState("");
  return (
    <div className="rounded-xl border border-[var(--border)] p-3" data-testid={testId}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-[var(--text)]">{title}</h4>
        {typeof max === "number" && (
          <span className="text-[11px] text-[var(--muted)]">{ids.length}/{max}</span>
        )}
      </div>
      {hint && <p className="mt-0.5 text-[11px] text-[var(--muted)]">{hint}</p>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {ids.length === 0 ? (
          <span className="text-[11px] text-[var(--muted)]">Пока никого</span>
        ) : (
          ids.map((id) => (
            <span
              key={id}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] px-2 py-0.5 text-[11px] text-[var(--text)]"
            >
              {id}
              {onRemove && (
                <button
                  type="button"
                  onClick={() => void onRemove(id)}
                  disabled={busy}
                  aria-label={`Убрать: ${id}`}
                  className="rounded-full text-[var(--muted)] hover:text-[var(--danger)] disabled:opacity-50"
                >
                  ×
                </button>
              )}
            </span>
          ))
        )}
      </div>
      <form
        className="mt-2 flex flex-wrap items-center gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          const raw = value.trim();
          if (!raw) return;
          setValue("");
          void onAdd(raw);
        }}
      >
        <label htmlFor={inputId} className="sr-only">{inputLabel}</label>
        <input
          id={inputId}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={placeholder}
          className="min-w-[160px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-xs text-[var(--text)]"
        />
        <button
          type="submit"
          disabled={busy || !value.trim()}
          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] px-2 py-1 text-xs font-semibold disabled:opacity-50"
        >
          <UserPlus className="h-3.5 w-3.5" />{addLabel}
        </button>
      </form>
    </div>
  );
}
