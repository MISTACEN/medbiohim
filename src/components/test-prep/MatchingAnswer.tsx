"use client";

import { ChemRichText } from "@/modules/subjects/submodules/chem-text";
import { optionKey, optionLabel } from "@/components/test-prep/answers";
import type { PreparationController } from "@/components/test-prep/usePreparation";
import type { QuestionView } from "@/components/test-prep/view";
import { SafeCtaBar } from "@/components/test-prep/SafeCtaBar";

/** Pick one right-hand label for each left-hand matching option. */
export function MatchingAnswer({ page, view }: { page: PreparationController; view: QuestionView }) {
  const { q, answers, checked, experience, answer, setAnswers } = page;
  const { options, matchRights, isChecking } = view;
  const values = readValues(answers[q.id], options.length);
  const disabled = Boolean(checked[q.id]) || isChecking;
  const encoded = JSON.stringify(values);
  const hasSelection = values.some((value) => value.trim());

  function update(index: number, value: string) {
    setAnswers((previous) => {
      const next = readValues(previous[q.id], options.length);
      next[index] = value;
      return { ...previous, [q.id]: JSON.stringify(next) };
    });
  }

  function reset() {
    setAnswers((previous) => ({ ...previous, [q.id]: JSON.stringify(options.map(() => "")) }));
  }

  return (
    <>
      <div data-matching-answer="" className="min-w-0 space-y-3">
        {options.map((option, index) => {
          const key = optionKey(option, index);
          return (
            <div key={`${key}-${index}`} className="grid min-w-0 grid-cols-1 gap-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center sm:gap-3">
              <div className="min-w-0 text-sm font-semibold">
                <span className="mr-2 text-xs font-bold text-[var(--muted)]">{key} →</span>
                <ChemRichText text={optionLabel(option)} className="inline" />
              </div>
              <select
                aria-label={`${key} — ${optionLabel(option)}`}
                value={values[index]}
                disabled={disabled}
                onChange={(event) => update(index, event.target.value)}
                className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--card)] p-2.5 text-sm"
              >
                <option value="">— выберите значение —</option>
                {matchRights.map((right, rightIndex) => (
                  <option key={`${right}-${rightIndex}`} value={right}>{right}</option>
                ))}
              </select>
            </div>
          );
        })}
        <div data-testid="matching-selected-pairs" className="min-w-0 space-y-1 break-words text-xs text-[var(--muted)]">
          {options.map((option, index) => values[index] ? (
            <div key={`${optionKey(option, index)}-selected`}>
              <span className="font-semibold">{optionKey(option, index)} → </span>{values[index]}
            </div>
          ) : null)}
        </div>
      </div>
      {!checked[q.id] ? (
        <SafeCtaBar active>
          <button
            type="button"
            disabled={disabled || !hasSelection}
            onClick={() => void answer(encoded)}
            className="btn-primary inline-flex min-h-11 items-center justify-center"
          >
            {isChecking ? "Проверяем…" : experience === "prepare" ? "Проверить соответствие" : "Сохранить ответ"}
          </button>
          {hasSelection ? (
            <button type="button" disabled={disabled} onClick={reset} className="btn-ghost inline-flex min-h-11 items-center">
              Сбросить
            </button>
          ) : null}
        </SafeCtaBar>
      ) : null}
    </>
  );
}

function readValues(raw: string | undefined, count: number): string[] {
  let parsed: unknown;
  try { parsed = JSON.parse(raw || "[]"); } catch { parsed = []; }
  return Array.from({ length: count }, (_, index) => Array.isArray(parsed) ? String(parsed[index] ?? "") : "");
}
