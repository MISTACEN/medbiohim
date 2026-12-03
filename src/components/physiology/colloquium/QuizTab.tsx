"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { quiz } from "./data";

/** Вкладка «Проверочный тест»: мини-викторина с разбором ответов. */
export default function QuizTab() {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [checked, setChecked] = useState(false);
  const score = quiz.reduce((sum, item, index) => sum + (answers[index] === item.correct ? 1 : 0), 0);

  function reset() {
    setAnswers({});
    setChecked(false);
  }

  return (
    <section className="space-y-4" aria-label="Проверочный тест">
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="font-bold text-[var(--text)]">Проверка знаний</h2>
          <p className="text-sm text-[var(--muted)]">Выберите один ответ в каждом вопросе, затем проверьте результат.</p>
        </div>
        <button type="button" onClick={reset} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] px-3 text-sm font-semibold text-[var(--text)]">
          <RotateCcw className="h-4 w-4" aria-hidden />Сбросить
        </button>
      </div>

      {quiz.map((item, index) => (
        <article key={item.q} className="card space-y-3 p-4 sm:p-5">
          <h3 className="text-sm font-bold leading-6 text-[var(--text)]">{index + 1}. {item.q}</h3>
          <div className="grid gap-2">
            {item.options.map((option, optionIndex) => {
              const selected = answers[index] === optionIndex;
              const correct = checked && optionIndex === item.correct;
              const wrong = checked && selected && optionIndex !== item.correct;
              return (
                <label
                  key={option}
                  className={
                    "flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm leading-5 " +
                    (correct
                      ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)]"
                      : wrong
                        ? "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]"
                        : selected
                          ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                          : "border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)]")
                  }
                >
                  <input
                    type="radio"
                    name={"quiz-" + index}
                    checked={selected}
                    disabled={checked}
                    onChange={() => setAnswers((previous) => ({ ...previous, [index]: optionIndex }))}
                    className="mt-1"
                  />
                  <span className="text-[var(--text)]">{option}</span>
                </label>
              );
            })}
          </div>
          {checked && (
            <p className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 text-sm leading-6 text-[var(--text)]">
              {answers[index] === item.correct ? "Верно. " : "Правильный ответ: " + item.options[item.correct] + ". "}
              <span className="text-[var(--muted)]">{item.why}</span>
            </p>
          )}
        </article>
      ))}

      {checked ? (
        <div className="card p-4">
          <div className="text-xl font-black text-[var(--text)]">Результат: {score} из {quiz.length}</div>
          <p className="mt-1 text-sm text-[var(--muted)]">Разберите пояснения к ошибкам и пройдите тест ещё раз.</p>
          <button type="button" onClick={reset} className="mt-3 min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-bold text-[var(--text)]">
            Пройти повторно
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setChecked(true)} className="min-h-11 rounded-xl bg-[var(--primary)] px-5 text-sm font-bold text-white">
          Проверить ответы
        </button>
      )}
    </section>
  );
}
