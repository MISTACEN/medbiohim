"use client";

/** Шкала самопроверки открытого ответа 0–3 (показывается после эталона). */

import { EXAM_CRITERIA } from "@/lib/histology/examCriteria";

export type ExamCriteriaScaleProps = {
  /** Уникальное имя radio-группы (одно на ответ). */
  name: string;
  /** Выбранный балл; undefined — ещё не выбрано. */
  value?: number;
  onSelect: (score: number) => void;
};

export function ExamCriteriaScale({ name, value, onSelect }: ExamCriteriaScaleProps) {
  return (
    <fieldset
      data-testid="criteria-scale"
      className="mt-3 rounded-xl border border-[var(--border)] px-3 py-2"
    >
      <legend className="px-1 text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">
        Самопроверка по критериям (0–3)
      </legend>
      <div className="mt-1 space-y-1">
        {EXAM_CRITERIA.map((item) => {
          const active = value === item.score;
          return (
            <label
              key={item.score}
              className={
                "flex cursor-pointer items-start gap-2 rounded-lg border px-2 py-1.5 text-sm transition " +
                (active
                  ? "border-indigo-400 bg-indigo-50 text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-100"
                  : "border-transparent hover:bg-slate-50 dark:hover:bg-slate-800")
              }
            >
              <input
                type="radio"
                name={name}
                value={item.score}
                checked={active}
                onChange={() => onSelect(item.score)}
                className="mt-1 shrink-0 accent-indigo-600"
              />
              <span className="min-w-0">
                <span className="font-extrabold tabular-nums">{item.score}</span>
                <span aria-hidden="true"> — </span>
                <span className="font-semibold">{item.title}</span>
                <span className="mt-0.5 block text-xs leading-5 text-[var(--muted)]">{item.description}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export default ExamCriteriaScale;
