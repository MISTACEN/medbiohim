"use client";

/**
 * Прохождение теста по своему конспекту.
 *
 * Два типа вопросов, как в Квизли: закрытые (варианты) и открытые — студент
 * отвечает своими словами, а после ответа сверяется с эталоном и ставит себе
 * «верно / частично / неверно». Частичный ответ даёт половину балла: это
 * честная самооценка по эталону, а не ИИ-догадка.
 */
import { useState } from "react";
import Link from "next/link";

export type QuizOption = { label: string; correct: boolean };
export type QuizQuestion = {
  text: string;
  options: QuizOption[];
  explanation?: string;
  /** Открытый вопрос: эталон для сверки. */
  reference?: string;
};
export type OwnQuiz = { id: string; title: string; questions: QuizQuestion[] };

type SelfVerdict = "full" | "partial" | "none";

export function OwnQuizRunner({
  quiz,
  onRestart,
  onRegenerate,
  regenerating = false,
}: {
  quiz: OwnQuiz;
  onRestart: () => void;
  onRegenerate?: () => void;
  regenerating?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState(0);
  const [answerText, setAnswerText] = useState("");
  const [showReference, setShowReference] = useState(false);
  const [verdict, setVerdict] = useState<SelfVerdict | null>(null);
  const [done, setDone] = useState(false);
  const question = quiz.questions[index];

  if (!question) return null;
  const isOpen = !question.options.length && Boolean(question.reference);
  const isCorrect = checked && picked != null && Boolean(question.options[picked]?.correct);
  const prettyScore = Number.isInteger(score) ? String(score) : score.toFixed(1);

  function next() {
    if (index + 1 >= quiz.questions.length) {
      setDone(true);
      return;
    }
    setIndex((value) => value + 1);
    setPicked(null);
    setChecked(false);
    setAnswerText("");
    setShowReference(false);
    setVerdict(null);
  }

  function restart() {
    setIndex(0);
    setPicked(null);
    setChecked(false);
    setScore(0);
    setAnswerText("");
    setShowReference(false);
    setVerdict(null);
    setDone(false);
  }

  function selfCheck(value: SelfVerdict) {
    if (verdict) return;
    setVerdict(value);
    setScore((current) => current + (value === "full" ? 1 : value === "partial" ? 0.5 : 0));
  }

  if (done) {
    return (
      <div className="card p-5 text-center" data-testid="own-quiz-result">
        <p className="text-4xl font-extrabold">{prettyScore} / {quiz.questions.length}</p>
        <p className="mt-1 text-sm text-slate-500">баллов · частичный ответ даёт 0,5</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={restart} className="min-h-[44px] rounded-xl bg-slate-900 px-4 text-sm font-bold text-white">
            Пройти заново
          </button>
          {onRegenerate && (
            <button
              type="button"
              onClick={onRegenerate}
              disabled={regenerating}
              className="min-h-[44px] rounded-xl border px-4 text-sm font-semibold disabled:opacity-40"
              data-testid="own-quiz-regenerate"
            >
              {regenerating ? "Собираю…" : "Собрать другие вопросы"}
            </button>
          )}
          <Link href="/tests" className="inline-flex min-h-[44px] items-center rounded-xl border px-4 text-sm font-semibold">К тестам</Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <p className="text-xs text-slate-500">
        Вопрос {index + 1} из {quiz.questions.length} · баллов {prettyScore}
      </p>
      <div className="card p-4">
        <p className="text-base font-semibold">{question.text}</p>

        {isOpen ? (
          <div className="mt-3 space-y-2">
            <textarea
              value={answerText}
              onChange={(event) => setAnswerText(event.target.value)}
              disabled={showReference}
              placeholder="Ответьте своими словами — потом сверьтесь с эталоном"
              className="min-h-[110px] w-full rounded-xl border p-3 text-sm"
              data-testid="own-quiz-open-answer"
            />
            {!showReference ? (
              <button
                type="button"
                onClick={() => setShowReference(true)}
                disabled={answerText.trim().length < 3}
                className="min-h-[44px] rounded-xl bg-slate-900 px-4 text-sm font-bold text-white disabled:opacity-40"
              >
                Сверить с эталоном
              </button>
            ) : (
              <div className="space-y-2">
                <p className="rounded-xl bg-slate-50 p-2 text-sm text-slate-700" data-testid="own-quiz-reference">
                  <span className="font-bold">Эталон: </span>{question.reference}
                </p>
                <div className="flex flex-wrap gap-2">
                  {([["full", "Верно"], ["partial", "Частично"], ["none", "Неверно"]] as Array<[SelfVerdict, string]>).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => selfCheck(value)}
                      disabled={Boolean(verdict)}
                      aria-pressed={verdict === value}
                      className={
                        "min-h-[44px] rounded-xl border px-4 text-sm font-semibold " +
                        (verdict === value ? "border-indigo-400 bg-indigo-50" : "")
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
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
        )}

        {checked && (
          <p className={"mt-2 text-sm font-semibold " + (isCorrect ? "text-[var(--status-ok-fg)]" : "text-[var(--status-critical-fg)]")} data-testid="own-quiz-verdict">
            {isCorrect ? "Верно" : `Неверно. Правильный: ${question.options.find((option) => option.correct)?.label || "—"}`}
          </p>
        )}
        {checked && question.explanation && (
          <p className="mt-1 rounded-xl bg-slate-50 p-2 text-xs text-slate-600">По конспекту: {question.explanation}</p>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          {isOpen ? (
            <button
              type="button"
              onClick={next}
              disabled={!verdict}
              className="min-h-[44px] rounded-xl border px-4 text-sm font-semibold disabled:opacity-40"
            >
              {index + 1 >= quiz.questions.length ? "Итог" : "Дальше"}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => { if (picked == null) return; setChecked(true); if (question.options[picked]?.correct) setScore((value) => value + 1); }}
                disabled={picked == null || checked}
                className="min-h-[44px] rounded-xl bg-slate-900 px-4 text-sm font-bold text-white disabled:opacity-40"
              >
                Проверить
              </button>
              <button
                type="button"
                onClick={next}
                disabled={!checked}
                className="min-h-[44px] rounded-xl border px-4 text-sm font-semibold disabled:opacity-40"
              >
                {index + 1 >= quiz.questions.length ? "Итог" : "Дальше"}
              </button>
            </>
          )}
          <button type="button" onClick={onRestart} className="ml-auto min-h-[44px] rounded-xl border px-3 text-xs font-semibold">
            Новый тест
          </button>
        </div>
      </div>
    </>
  );
}
