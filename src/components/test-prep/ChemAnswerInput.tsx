"use client";

/**
 * Поле ответа по химии: студент печатает обычную строку (C2H5OH2+), а видит
 * настоящую формулу (C₂H₅OH₂⁺). Кнопки вставляют заряд, стрелки и индексы —
 * набор «как в тетради» без знания разметки.
 */
import { useRef } from "react";
import { formulaToUnicode } from "@/lib/chemistry/formula";

const QUICK_INSERTS = ["₂", "₃", "₄", "⁺", "⁻", "→", "⇌", "↑", "↓", "·", "°"];

export function ChemAnswerInput({
  value,
  onChange,
  disabled,
  placeholder,
  minRows = 4,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  placeholder?: string;
  minRows?: number;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  function insert(token: string) {
    const el = ref.current;
    if (!el || disabled) return;
    // Кнопки нажимают до фокуса в поле: тогда курсора нет и вставляем в конец,
    // а не в начало (иначе «C2H5OH2+» + «⁺» даёт «⁺C2H5OH2+»).
    const focused = document.activeElement === el;
    const start = focused ? el.selectionStart ?? value.length : value.length;
    const end = focused ? el.selectionEnd ?? start : value.length;
    const next = value.slice(0, start) + token + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    });
  }

  return (
    <div className="space-y-2">
      <textarea
        ref={ref}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          const formatted = formulaToUnicode(value);
          if (formatted !== value) onChange(formatted);
        }}
        placeholder={placeholder || "Введите свой ответ…"}
        rows={minRows}
        className="w-full rounded-xl border p-4 text-sm outline-none focus:border-indigo-400"
      />
      <div className="flex flex-wrap items-center gap-1">
        {QUICK_INSERTS.map((token) => (
          <button
            key={token}
            type="button"
            disabled={disabled}
            onClick={() => insert(token)}
            className="h-8 min-w-8 rounded-xl border px-2 text-sm font-medium hover:bg-[var(--background)] disabled:opacity-50"
            aria-label={"Вставить " + token}
          >
            {token}
          </button>
        ))}
      </div>
      {value.trim() ? (
        <div className="rounded-xl border border-dashed px-3 py-2">
          <div className="text-[11px] uppercase tracking-wide text-[var(--muted)]">Так это прочитает проверяющий</div>
          <div className="mt-1 text-base">
            <span className="font-medium">{formulaToUnicode(value)}</span>
          </div>
        </div>
      ) : null}
      <p className="text-xs text-[var(--muted)]">
        Печатайте как удобно: <code>C2H5OH2+</code> само превратится в <code>C₂H₅OH₂⁺</code>,{" "}
        <code>SO4^2-</code> — в <code>SO₄²⁻</code>. Заряд и стрелки можно вставить кнопками.
      </p>
    </div>
  );
}
