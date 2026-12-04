"use client";

import { useId, useState } from "react";
import { Lightbulb, RotateCcw } from "lucide-react";

/**
 * Мини-тест внутри текстовой страницы: вопрос, варианты, проверка сразу после
 * выбора, объяснение и «ещё раз».
 *
 * Компонент презентационный: вопросы приходят данными из content.ts страницы,
 * поэтому факты можно сверить с текстом тестом, а не искать в разметке. Эталон
 * здесь — индекс верного варианта: мини-тесты статические, без API и без
 * серверной проверки.
 *
 * Тап-зоны вариантов и кнопок — не меньше 44 px (min-h-[44px]), цвета — только
 * семантические токены темы (--status-ok/warn/critical/info), без сырых
 * amber/rose/emerald: гейт status-tokens и тёмные темы.
 */

export type InlineQuizQuestion = {
  /** Стабильный ключ вопроса внутри страницы. */
  id: string;
  /** Формулировка вопроса. */
  prompt: string;
  /** Варианты ответа; ровно один верный. */
  options: readonly string[];
  /** Индекс верного варианта в options. */
  correctIndex: number;
  /** Разбор: почему верный вариант верный. */
  explanation: string;
};

const LETTERS = ["А", "Б", "В", "Г", "Д", "Е", "Ж", "З"];

const OPTION_IDLE =
  "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:border-[var(--primary)] hover:bg-[var(--primary-soft)]";
const OPTION_CORRECT =
  "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]";
const OPTION_WRONG =
  "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]";
const OPTION_DIM = "border-[var(--border)] bg-[var(--card)] text-[var(--muted)]";

function optionClass(answered: boolean, isCorrect: boolean, isPicked: boolean): string {
  if (!answered) return OPTION_IDLE;
  if (isCorrect) return OPTION_CORRECT;
  if (isPicked) return OPTION_WRONG;
  return OPTION_DIM;
}

export function InlineQuiz({
  title = "Проверьте себя",
  intro,
  questions,
  className = "",
}: {
  /** Заголовок блока; по умолчанию «Проверьте себя». */
  title?: string;
  /** Одна строка о том, что это за вопросы. */
  intro?: string;
  /** 2–3 вопроса страницы. Пустой список блок не рендерит. */
  questions: readonly InlineQuizQuestion[];
  className?: string;
}) {
  const headingId = useId();
  const [answers, setAnswers] = useState<Record<string, number>>({});

  if (questions.length === 0) return null;

  // Счётчик выводится из состояния, а не копится отдельно: «ещё раз» честно
  // снимает прошлый правильный ответ и не оставляет накрученный результат.
  const correctCount = questions.reduce(
    (total, question) => total + (answers[question.id] === question.correctIndex ? 1 : 0),
    0,
  );
  const answeredCount = questions.filter((question) => question.id in answers).length;

  function answer(question: InlineQuizQuestion, optionIndex: number) {
    setAnswers((current) =>
      question.id in current ? current : { ...current, [question.id]: optionIndex },
    );
  }

  function retry(questionId: string) {
    setAnswers((current) => {
      const next = { ...current };
      delete next[questionId];
      return next;
    });
  }

  return (
    <section className={"card p-5 " + className} aria-labelledby={headingId}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--on-primary-soft)]">
            Мини-тест
          </p>
          <h2 id={headingId} className="mt-1 text-lg font-bold text-[var(--text)]">
            {title}
          </h2>
        </div>
        <p className="text-sm font-semibold text-[var(--muted)]" aria-live="polite">
          Правильно: {correctCount} из {questions.length}
        </p>
      </div>
      {intro ? <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{intro}</p> : null}

      <ol className="mt-4 space-y-4">
        {questions.map((question, questionIndex) => {
          const picked = answers[question.id];
          const answered = picked !== undefined;
          const isCorrect = answered && picked === question.correctIndex;
          const promptId = headingId + "-q" + questionIndex;

          return (
            <li
              key={question.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4"
            >
              <p id={promptId} className="text-sm font-semibold leading-6 text-[var(--text)]">
                {question.prompt}
              </p>

              <div role="group" aria-labelledby={promptId} className="mt-3 grid gap-2">
                {question.options.map((option, optionIndex) => (
                  <button
                    key={option}
                    type="button"
                    disabled={answered}
                    aria-pressed={picked === optionIndex}
                    onClick={() => answer(question, optionIndex)}
                    className={
                      "flex min-h-[44px] w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition disabled:cursor-default " +
                      optionClass(answered, optionIndex === question.correctIndex, picked === optionIndex)
                    }
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-current text-xs font-bold"
                    >
                      {LETTERS[optionIndex] ?? optionIndex + 1}
                    </span>
                    <span className="leading-5">{option}</span>
                  </button>
                ))}
              </div>

              {answered ? (
                <div className="mt-3">
                  <p
                    role="status"
                    aria-live="polite"
                    className={
                      "text-sm font-semibold " +
                      (isCorrect
                        ? "text-[var(--status-ok-fg)]"
                        : "text-[var(--status-critical-fg)]")
                    }
                  >
                    {isCorrect ? "Верно!" : "Неверно — верный вариант подсвечен."}
                  </p>

                  <div className="mt-2 rounded-xl bg-[var(--status-info-bg)] p-3 text-sm leading-relaxed text-[var(--status-info-fg)]">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Lightbulb aria-hidden="true" className="h-4 w-4" />
                      Почему так
                    </span>
                    <span className="mt-1 block">{question.explanation}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => retry(question.id)}
                    className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-sm font-semibold text-[var(--text)] transition hover:bg-[var(--primary-soft)]"
                  >
                    <RotateCcw aria-hidden="true" className="h-4 w-4" />
                    Ещё раз
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      {answeredCount === questions.length ? (
        <button
          type="button"
          onClick={() => setAnswers({})}
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-sm font-semibold text-[var(--text)] transition hover:bg-[var(--primary-soft)]"
        >
          <RotateCcw aria-hidden="true" className="h-4 w-4" />
          Пройти ещё раз
        </button>
      ) : null}
    </section>
  );
}
