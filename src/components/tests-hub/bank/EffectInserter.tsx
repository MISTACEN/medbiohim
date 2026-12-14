"use client";

import { useState } from "react";

import { EFFECT_ENTRIES, effectSigns } from "@/lib/chemistry/effects";

/**
 * Компактный вставщик разметки эффекта в текст ответа.
 *
 * Только строка: выбранный id превращается в `{{eff:id}}`, а в тесте он
 * рендерится чипом (`RichChemText`). Никакой проверки орфографии и подстановки
 * названий здесь нет — редактор остаётся редактором.
 */
export function EffectInserter({
  onInsert,
  className,
}: {
  onInsert: (token: string) => void;
  className?: string;
}) {
  const [selected, setSelected] = useState(EFFECT_ENTRIES[0]?.id ?? "");

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          aria-label="Эффект для вставки в разбор"
          className="min-w-0 flex-1 rounded-xl border bg-white px-2 py-1.5 text-xs text-[var(--muted)]"
        >
          {EFFECT_ENTRIES.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {`${entry.group} · ${effectSigns(entry)} · ${entry.name}`}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!selected}
          onClick={() => selected && onInsert(`{{eff:${selected}}}`)}
          className="rounded-xl border bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--primary)] disabled:opacity-40"
        >
          вставить
        </button>
      </div>
      <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
        В разборе должен быть чип эффекта, а не только текст:{" "}
        <code className="rounded bg-white px-1">{"{{eff:id}}"}</code> показывается чипом в тесте.
      </p>
    </div>
  );
}
