"use client";

/** Задание «описать клетку по памятке» (устаревший четвёртый блок экзамена). */

import { RotateCcw } from "lucide-react";

import type {
  SelfWorkCellMemo,
  SelfWorkCheckResult,
} from "@/lib/histology/selfWorkTypes";
import { selfWorkResultLabel } from "@/lib/histology/openAnswerCheck";
import { CheckResultPanel } from "@/components/questions/CheckResultPanel";
import { ExamCriteriaScale } from "@/components/lectures/ExamCriteriaScale";

export type ExamMemoSectionProps = {
  memo: SelfWorkCellMemo;
  answer: string;
  result: SelfWorkCheckResult | null;
  criteriaScore?: number;
  criteriaName: string;
  locked?: boolean;
  onAnswer: (value: string) => void;
  onCheck: () => void;
  onRepeat: () => void;
  onCriteria: (score: number) => void;
};

export function ExamMemoSection({
  memo,
  answer,
  result,
  criteriaScore,
  criteriaName,
  locked = false,
  onAnswer,
  onCheck,
  onRepeat,
  onCriteria,
}: ExamMemoSectionProps) {
  const readOnly = Boolean(result) || locked;

  return (
    <section data-testid="exam-memo" className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--primary)]">
        Описать клетку по памятке · открывает «4»
      </div>
      <h4 className="mt-1 text-sm font-extrabold text-slate-900 dark:text-slate-100">{memo.title}</h4>

      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
        {memo.steps.map((step, index) => (
          <li key={`${step.title}-${index}`}>
            <span className="font-semibold text-slate-900 dark:text-slate-100">{step.title}</span>
            {step.hint ? <span className="text-[var(--muted)]"> — {step.hint}</span> : null}
          </li>
        ))}
      </ol>

      <label htmlFor="exam-memo-answer" className="mt-3 block text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">
        Описание клетки по памятке
      </label>
      <textarea
        id="exam-memo-answer"
        value={answer}
        rows={5}
        disabled={readOnly}
        onChange={(event) => onAnswer(event.target.value)}
        placeholder="Название и окраска → строение → источник развития → функции…"
        className="mt-1 w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm leading-6 outline-none transition focus:border-[var(--primary)] disabled:opacity-70 dark:bg-slate-900"
      />
      <div className="mt-2 flex justify-end">
        <button
          type="button"
          disabled={!answer.trim() || readOnly}
          onClick={onCheck}
          className="btn-primary px-4 py-2 text-sm disabled:opacity-40"
        >
          Проверить описание
        </button>
      </div>

      {result ? (
        <>
          <CheckResultPanel result={result} statusLabel={selfWorkResultLabel(result)} />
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

      {memo.samples.length ? (
        <div className="mt-4">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">Образцы описания</div>
          <div className="mt-1 space-y-2">
            {memo.samples.map((sample) => (
              <details
                key={sample.id}
                className="rounded-xl border border-[var(--border)] bg-white px-3 py-2 dark:bg-slate-900"
              >
                <summary className="cursor-pointer select-none text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {sample.title}
                </summary>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--muted)]">{sample.text}</p>
              </details>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

export default ExamMemoSection;
