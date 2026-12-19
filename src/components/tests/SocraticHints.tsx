"use client";

/**
 * У-754: Socratic-подсказки в тесте. Кнопка «Подсказка» открывает шаги по
 * одному (общее направление → сужение), всего два шага. После двух подсказок
 * вместо третьей появляется «Разбор», но только когда ответ уже проверен:
 * до сдачи эталон и разбор не раскрываются.
 */
import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown, Lightbulb } from "lucide-react";
import {
  MAX_HINT_STEPS,
  canShowHint,
  hintForStep,
  type SocraticQuestionInput,
} from "@/lib/socratic-hints";

export type SocraticHintsProps = {
  question: SocraticQuestionInput & { number?: number };
  /** Ответ уже проверен: только после проверки можно открыть разбор. */
  checked: boolean;
  /** Разбор вопроса, раскрываемый после двух подсказок и проверки ответа. */
  breakdown?: ReactNode;
  className?: string;
};

export function SocraticHints({ question, checked, breakdown, className = "" }: SocraticHintsProps) {
  const [open, setOpen] = useState(0);
  const [breakdownOpen, setBreakdownOpen] = useState(false);

  // Новый вопрос — подсказки снова закрыты.
  useEffect(() => {
    setOpen(0);
    setBreakdownOpen(false);
  }, [question.text, question.number]);

  const steps = [1, 2].filter((step) => canShowHint(step));
  const revealed = Math.min(open, MAX_HINT_STEPS);
  const exhausted = revealed >= MAX_HINT_STEPS;

  return (
    <section
      data-testid="socratic-hints"
      aria-label="Подсказки"
      className={
        "rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-left " + className
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-indigo-700">
          Подсказка по шагам
        </span>
        <span className="text-[11px] text-slate-500" data-testid="socratic-hints-count">
          Открыто: {revealed} из {MAX_HINT_STEPS}
        </span>
      </div>

      {revealed > 0 && (
        <ol className="mt-2 space-y-2">
          {steps.slice(0, revealed).map((step) => (
            <li
              key={step}
              data-testid={`socratic-hint-${step}`}
              className="rounded-xl bg-white/70 p-2.5 text-sm leading-6 text-slate-700"
            >
              <span className="mr-1 font-bold text-indigo-700">{step}.</span>
              {hintForStep(question, step)}
            </li>
          ))}
        </ol>
      )}

      {!exhausted ? (
        <button
          type="button"
          onClick={() => setOpen((value) => Math.min(value + 1, MAX_HINT_STEPS))}
          className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-full border border-indigo-300 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50"
        >
          <Lightbulb aria-hidden="true" className="h-3.5 w-3.5" />
          {revealed === 0 ? "Подсказка" : `Подсказка ${revealed + 1} из ${MAX_HINT_STEPS}`}
        </button>
      ) : !checked ? (
        <p className="mt-2 text-xs text-slate-500" data-testid="socratic-breakdown-locked">
          Обе подсказки открыты. Разбор откроется после проверки ответа.
        </p>
      ) : (
        <>
          <button
            type="button"
            onClick={() => setBreakdownOpen((value) => !value)}
            aria-expanded={breakdownOpen}
            className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-indigo-700"
          >
            <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
            Разбор
          </button>
          {breakdownOpen && (
            <div data-testid="socratic-breakdown" className="mt-2 rounded-xl bg-slate-50 p-3">
              {breakdown ?? (
                <p className="text-sm leading-6 text-slate-600">Разбора в источнике нет.</p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
