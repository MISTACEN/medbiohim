"use client";

/** Задание 4 — вопросы открытого типа: письменные ответы по памяти,
 *  проверка по эталону, критериальная самопроверка 0–3 и итог блока. */

import { RotateCcw } from "lucide-react";

import type {
  SelfWorkCheckResult,
  SelfWorkKeyPoint,
  SelfWorkOpenQuestion,
  SelfWorkTopic,
} from "@/lib/histology/selfWorkTypes";
import { selfWorkResultLabel } from "@/lib/histology/openAnswerCheck";
import { CheckResultPanel } from "@/components/questions/CheckResultPanel";
import { ExamCriteriaScale } from "@/components/lectures/ExamCriteriaScale";

type OpenTypeConfig = NonNullable<SelfWorkTopic["exam"]["openType"]>;

export type ExamOpenTypeSectionProps = {
  openType: OpenTypeConfig;
  questions: SelfWorkOpenQuestion[];
  answers: Record<string, string>;
  results: Record<string, SelfWorkCheckResult>;
  openTypeResult: SelfWorkCheckResult | null;
  criteriaScores: Record<string, number>;
  locked?: boolean;
  onAnswer: (key: string, value: string) => void;
  onCheck: (key: string, answer: string, points: SelfWorkKeyPoint[]) => void;
  onRepeat: (key: string) => void;
  onCriteria: (key: string, score: number) => void;
};

export function ExamOpenTypeSection({
  openType,
  questions,
  answers,
  results,
  openTypeResult,
  criteriaScores,
  locked = false,
  onAnswer,
  onCheck,
  onRepeat,
  onCriteria,
}: ExamOpenTypeSectionProps) {
  return (
    <section data-testid="exam-open" className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--primary)]">
        {openType.title} · открывает «4»
      </div>
      {openType.intro ? <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{openType.intro}</p> : null}

      {questions.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--status-warn-fg)]">Вопросы открытого типа для этой темы не заполнены.</p>
      ) : (
        <ol className="mt-3 space-y-3">
          {questions.map((question) => {
            const key = `open:${question.id}`;
            const result = results[key];
            return (
              <li key={question.id} data-testid={key} className="rounded-xl border border-[var(--border)] p-3">
                <p className="text-sm font-semibold leading-6 text-slate-900 dark:text-slate-100">{question.prompt}</p>
                <label
                  htmlFor={`exam-${key}`}
                  className="mt-2 block text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]"
                >
                  Письменный ответ
                </label>
                <textarea
                  id={`exam-${key}`}
                  value={String(answers[key] ?? "")}
                  rows={3}
                  disabled={Boolean(result) || locked}
                  onChange={(event) => onAnswer(key, event.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm leading-6 outline-none transition focus:border-[var(--primary)] disabled:opacity-70 dark:bg-slate-900"
                />
                <div className="mt-2 flex justify-end gap-2">
                  {result ? (
                    <>
                      <span className="mr-auto self-center text-xs font-semibold text-[var(--muted)]">
                        {result.complete ? "✓ зачтено" : `разобрано ${result.score}/${result.max}`}
                      </span>
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => onRepeat(key)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 transition hover:border-[var(--primary)]/50 disabled:opacity-40 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        Повторить
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={!String(answers[key] ?? "").trim() || locked}
                      onClick={() => onCheck(key, String(answers[key] ?? ""), question.keyPoints ?? [])}
                      className="btn-primary px-4 py-2 text-sm disabled:opacity-40"
                    >
                      Проверить
                    </button>
                  )}
                </div>
                {result ? (
                  <>
                    <CheckResultPanel result={result} statusLabel={selfWorkResultLabel(result)} model={question.model} />
                    <ExamCriteriaScale
                      name={`exam-criteria-${key}`}
                      value={criteriaScores[key]}
                      onSelect={(score) => onCriteria(key, score)}
                    />
                  </>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}

      {openTypeResult ? (
        <div className="mt-3">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">Итог по заданию 4</div>
          <CheckResultPanel result={openTypeResult} statusLabel={selfWorkResultLabel(openTypeResult)} />
        </div>
      ) : null}
    </section>
  );
}

export default ExamOpenTypeSection;
