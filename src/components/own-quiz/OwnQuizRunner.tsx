"use client";

/** Прохождение теста по своему конспекту: вопрос → вердикт → итог. */
import { useState } from "react";
import Link from "next/link";

export type QuizOption = { label: string; correct: boolean };
export type QuizQuestion = { text: string; options: QuizOption[]; explanation?: string };
export type OwnQuiz = { id: string; title: string; questions: QuizQuestion[] };

export function OwnQuizRunner({ quiz, onRestart }: { quiz: OwnQuiz; onRestart: () => void }) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [right, setRight] = useState(0);
  const [done, setDone] = useState(false);
  const question = quiz.questions[index];

  if (!question) return null;
  const isCorrect = checked && picked != null && question.options[picked]?.correct;

  if (done) {
    return (
      <div className="card p-5 text-center" data-testid="own-quiz-result">
        <p className="text-4xl font-extrabold">{right} / {quiz.questions.length}</p>
        <p className="mt-1 text-sm text-slate-500">верных ответов</p>
        <div className="mt-4 flex justify-center gap-2">
          <button
            type="button"
            onClick={() => { setIndex(0); setPicked(null); setChecked(false); setRight(0); setDone(false); }}
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white"
          >
            Пройти заново
          </button>
          <Link href="/tests" className="rounded-xl border px-4 py-2 text-sm font-semibold">К тестам</Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <p className="text-xs text-slate-500">Вопрос {index + 1} из {quiz.questions.length} · верно {right}</p>
      <div className="card p-4">
        <p className="text-base font-semibold">{question.text}</p>
        <div className="mt-3 space-y-2">
          {question.options.map((option, optionIndex) => {
            const isPicked = picked === optionIndex;
            const state = checked ? (option.correct ? "ok" : isPicked ? "bad" : "idle") : isPicked ? "picked" : "idle";
            return (
              <button
                key={optionIndex}
                type="button"
                onClick={() => { if (!checked) setPicked(optionIndex); }}
                className={
                  "flex min-h-[46px] w-full items-center gap-2 rounded-xl border px-3 text-left text-sm " +
                  (state === "ok" ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)]" :
                   state === "bad" ? "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]" :
                   state === "picked" ? "border-indigo-400 bg-indigo-50" : "border-slate-200")
                }
                data-testid={`own-quiz-option-${optionIndex}`}
              >
                <span className="font-bold text-slate-500">{String.fromCharCode(65 + optionIndex)}</span>
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>
        {checked && (
          <p className={"mt-2 text-sm font-semibold " + (isCorrect ? "text-[var(--status-ok-fg)]" : "text-[var(--status-critical-fg)]")} data-testid="own-quiz-verdict">
            {isCorrect ? "Верно" : `Неверно. Правильный: ${question.options.find((option) => option.correct)?.label || "—"}`}
          </p>
        )}
        {checked && question.explanation && (
          <p className="mt-1 rounded-xl bg-slate-50 p-2 text-xs text-slate-600">По конспекту: {question.explanation}</p>
        )}
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => { if (picked == null) return; setChecked(true); if (question.options[picked]?.correct) setRight((value) => value + 1); }}
            disabled={picked == null || checked}
            className="min-h-[44px] rounded-xl bg-slate-900 px-4 text-sm font-bold text-white disabled:opacity-40"
          >
            Проверить
          </button>
          <button
            type="button"
            onClick={() => {
              if (index + 1 >= quiz.questions.length) { setDone(true); return; }
              setIndex((value) => value + 1); setPicked(null); setChecked(false);
            }}
            disabled={!checked}
            className="min-h-[44px] rounded-xl border px-4 text-sm font-semibold disabled:opacity-40"
          >
            {index + 1 >= quiz.questions.length ? "Итог" : "Дальше"}
          </button>
          <button type="button" onClick={onRestart} className="ml-auto min-h-[44px] rounded-xl border px-3 text-xs font-semibold">
            Новый тест
          </button>
        </div>
      </div>
    </>
  );
}
