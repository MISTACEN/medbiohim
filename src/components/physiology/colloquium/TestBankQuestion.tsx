"use client";

import { CheckCircle2 } from "lucide-react";
import type { BankQuestion } from "./test-bank";

/** Один вопрос банка методички: выбор варианта или сборка последовательности. */
export default function TestBankQuestion({ question, chosen, checked, onToggle }: {
  question: BankQuestion;
  chosen: number[];
  checked: boolean;
  onToggle: (number: number) => void;
}) {
  const isSequence = question.type === "sequence";
  const key = question.correct ?? [];

  return (
    <article className="card space-y-3 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-sm font-extrabold text-[var(--text)]">
          {question.number ?? question.id}
        </span>
        <h3 className="text-sm font-bold leading-6 text-[var(--text)]">{question.question}</h3>
      </div>

      {question.options && question.correct ? (
        <>
          <p className="text-xs text-[var(--muted)]">
            {isSequence
              ? "Нажимайте варианты в нужном порядке — номер позиции появится на кнопке."
              : question.correct.length > 1
                ? "Выберите все правильные варианты."
                : "Выберите один правильный вариант."}
          </p>
          <div className="grid gap-2">
            {question.options.map((option) => {
              const position = chosen.indexOf(option.number);
              const selected = position >= 0;
              const correctPosition = checked && isSequence && key[position] === option.number;
              const correctOption = checked && !isSequence && key.includes(option.number);
              const wrong = checked && selected && !correctPosition && !correctOption;
              return isSequence ? (
                <button
                  key={option.number}
                  type="button"
                  disabled={checked}
                  onClick={() => onToggle(option.number)}
                  className={
                    "flex min-h-11 items-start gap-3 rounded-xl border p-3 text-left text-sm leading-5 transition " +
                    (correctPosition
                      ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)]"
                      : wrong
                        ? "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]"
                        : selected
                          ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                          : "border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)]")
                  }
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--primary)] text-xs font-extrabold text-white">
                    {selected ? position + 1 : option.number}
                  </span>
                  <span className="min-w-0 flex-1 text-[var(--text)]">{option.text}</span>
                  {checked && correctPosition && <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--status-ok-fg)]" aria-hidden />}
                </button>
              ) : (
                <label
                  key={option.number}
                  className={
                    "flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm leading-5 " +
                    (correctOption
                      ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)]"
                      : wrong
                        ? "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]"
                        : selected
                          ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                          : "border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)]")
                  }
                >
                  <input
                    type={key.length > 1 ? "checkbox" : "radio"}
                    name={"bank-question-" + question.id}
                    checked={selected}
                    disabled={checked}
                    onChange={() => onToggle(option.number)}
                    className="mt-1"
                  />
                  <span className="min-w-0 flex-1 text-[var(--text)]">
                    <span className="mr-2 font-bold text-[var(--muted)]">{option.number})</span>
                    {option.text}
                  </span>
                  {correctOption && <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--status-ok-fg)]" aria-hidden />}
                </label>
              );
            })}
          </div>
          {checked && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 text-sm leading-6 text-[var(--text)]">
              <p><strong>{isSequence ? "Правильная последовательность:" : "Правильный ответ:"}</strong> {question.answer}</p>
              <p className="mt-1 text-[var(--muted)]">{question.why}</p>
            </div>
          )}
        </>
      ) : (
        <details className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
          <summary className="cursor-pointer text-sm font-bold text-[var(--primary)]">Показать ответ и пояснение</summary>
          <div className="mt-3 space-y-2">
            <p className="text-sm leading-6 text-[var(--text)]">{question.answer}</p>
            <p className="text-xs uppercase tracking-wide text-[var(--muted)]">{question.whyLabel ?? "Пояснение"}</p>
            <p className="text-sm leading-6 text-[var(--text)]">{question.why}</p>
          </div>
        </details>
      )}
    </article>
  );
}
