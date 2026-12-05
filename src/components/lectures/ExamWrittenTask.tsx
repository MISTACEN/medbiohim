"use client";

/** Письменное задание экзамена: textarea, проверка, разбор, эталон,
 *  критериальная самопроверка 0–3 и повтор. */

import { RotateCcw } from "lucide-react";

import type { SelfWorkCheckResult } from "@/lib/histology/selfWorkTypes";
import { selfWorkResultLabel } from "@/lib/histology/openAnswerCheck";
import { CheckResultPanel } from "@/components/questions/CheckResultPanel";
import { ExamCriteriaScale } from "@/components/lectures/ExamCriteriaScale";

export type ExamWrittenTaskProps = {
  testId: string;
  heading: string;
  fieldId: string;
  prompt: string;
  answer: string;
  result?: SelfWorkCheckResult;
  model?: string;
  explanation?: string;
  /** Выбранный балл самопроверки; undefined — ещё не выбран. */
  criteriaScore?: number;
  /** Уникальное имя radio-группы критериев. */
  criteriaName: string;
  /** Экзамен сдан по таймеру — поля только для чтения. */
  locked?: boolean;
  onAnswer: (value: string) => void;
  onCheck: () => void;
  onRepeat: () => void;
  onCriteria: (score: number) => void;
};

export function ExamWrittenTask({
  testId,
  heading,
  fieldId,
  prompt,
  answer,
  result,
  model,
  explanation,
  criteriaScore,
  criteriaName,
  locked = false,
  onAnswer,
  onCheck,
  onRepeat,
  onCriteria,
}: ExamWrittenTaskProps) {
  const readOnly = Boolean(result) || locked;

  return (
    <section data-testid={testId} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--primary)]">{heading}</div>
      <p className="mt-1 text-sm font-semibold leading-6 text-slate-900 dark:text-slate-100">{prompt}</p>

      <label htmlFor={fieldId} className="mt-3 block text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">
        Письменный ответ
      </label>
      <textarea
        id={fieldId}
        value={answer}
        rows={5}
        disabled={readOnly}
        onChange={(event) => onAnswer(event.target.value)}
        placeholder="Напишите ответ своими словами…"
        className="mt-1 w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm leading-6 outline-none transition focus:border-[var(--primary)] disabled:opacity-70 dark:bg-slate-900"
      />

      <div className="mt-2 flex justify-end">
        <button
          type="button"
          disabled={!answer.trim() || readOnly}
          onClick={onCheck}
          className="btn-primary px-4 py-2 text-sm disabled:opacity-40"
        >
          Проверить
        </button>
      </div>

      {result ? (
        <>
          <CheckResultPanel result={result} statusLabel={selfWorkResultLabel(result)} model={model} />
          {explanation ? <p className="mt-2 text-xs leading-5 text-[var(--muted)]">{explanation}</p> : null}
          <ExamCriteriaScale name={criteriaName} value={criteriaScore} onSelect={onCriteria} />
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              disabled={locked}
              onClick={onRepeat}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-[var(--primary)]/50 disabled:opacity-40 dark:bg-slate-900 dark:text-slate-200"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Повторить
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}

export default ExamWrittenTask;
