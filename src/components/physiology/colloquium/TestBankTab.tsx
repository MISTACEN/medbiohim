"use client";

import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { isBankAnswerCorrect, testBank, testModules } from "./test-bank";
import TestBankQuestion from "./TestBankQuestion";

/** Вкладка «Банк тестов»: прежняя логика выбора вариантов и проверки. */
export default function TestBankTab({ onQuiz }: { onQuiz: () => void }) {
  const [moduleId, setModuleId] = useState(testModules[0]?.id ?? "");
  const [answers, setAnswers] = useState<Record<number, number[]>>({});
  const [checked, setChecked] = useState(false);

  const scoped = useMemo(() => testBank.filter((question) => question.module === moduleId), [moduleId]);
  const score = scoped.filter((question) => isBankAnswerCorrect(question, answers[question.id] ?? [])).length;

  function reset() {
    setAnswers({});
    setChecked(false);
  }

  function toggle(id: number, optionNumber: number) {
    setAnswers((previous) => {
      const current = previous[id] ?? [];
      return {
        ...previous,
        [id]: current.includes(optionNumber) ? current.filter((value) => value !== optionNumber) : [...current, optionNumber],
      };
    });
  }

  return (
    <section className="space-y-4" aria-label="Банк тестов">
      <div className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-bold text-[var(--text)]">Банк тестовых заданий</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-[var(--muted)]">
              Выберите вариант в каждом задании и нажмите «Проверить ответы». Ответы не раскрываются до проверки;
              в заданиях на последовательность засчитывается только точный порядок.
            </p>
          </div>
          <span className="rounded-xl bg-[var(--primary-soft)] px-3 py-2 text-sm font-extrabold text-[var(--text)]">
            {testBank.length} заданий
          </span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {testModules.map((module) => (
            <button
              key={module.id}
              type="button"
              onClick={() => {
                setModuleId(module.id);
                reset();
              }}
              aria-pressed={moduleId === module.id}
              className={
                "min-h-11 rounded-xl border px-3 text-xs font-bold transition " +
                (moduleId === module.id
                  ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--text)]"
                  : "border-[var(--border)] bg-[var(--card)] text-[var(--muted)] hover:text-[var(--text)]")
              }
            >
              {module.title} · {module.range}
            </button>
          ))}
        </div>
      </div>

      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-sm text-[var(--muted)]">
          Вопросов в разделе: {scoped.length}. Выбрано ответов: {Object.values(answers).filter((list) => list.length > 0).length}.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={reset} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] px-3 text-sm font-semibold text-[var(--text)]">
            <RotateCcw className="h-4 w-4" aria-hidden />Сбросить
          </button>
          {checked ? (
            <button type="button" onClick={reset} className="min-h-11 rounded-xl bg-[var(--primary)] px-4 text-sm font-bold text-white">
              Пройти заново
            </button>
          ) : (
            <button type="button" onClick={() => setChecked(true)} className="min-h-11 rounded-xl bg-[var(--primary)] px-4 text-sm font-bold text-white">
              Проверить ответы
            </button>
          )}
        </div>
      </div>

      {checked && (
        <div className="card p-4" role="status">
          <div className="text-xl font-black text-[var(--text)]">Результат: {score} из {scoped.length}</div>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Правильные ответы подсвечены, под каждым вопросом — ключ из методички.
          </p>
        </div>
      )}

      {scoped.map((question) => (
        <TestBankQuestion
          key={question.id}
          question={question}
          chosen={answers[question.id] ?? []}
          checked={checked}
          onToggle={(optionNumber) => toggle(question.id, optionNumber)}
        />
      ))}

      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-sm text-[var(--muted)]">
          Всего материалов: {testBank.length} тестов, {scoped.length} в текущем разделе.
        </p>
        <button type="button" onClick={onQuiz} className="min-h-11 rounded-xl bg-[var(--primary)] px-4 text-sm font-bold text-white">
          Перейти к проверочному тесту
        </button>
      </div>
    </section>
  );
}
