"use client";

/**
 * Прохождение теста одного занятия гистологии (У-042b).
 *
 * Вопросы приходят из `tests-by-week.json` как есть: закрытые — с вариантами
 * (верных может быть несколько, тогда выбор несколькими нажатиями), открытые —
 * с эталоном и самооценкой «Верно / Неверно». Прогресс живёт в состоянии
 * компонента: тест занятия проходится за один заход, как в аудитории.
 */
import { useState } from "react";
import {
  answersMatch,
  parseCorrectIndexes,
  weeklyPlural,
  type HistologyWeeklyWeek,
} from "@/lib/histology-weekly";

type SelfVerdict = "ok" | "bad" | null;

const optionLetter = (index: number) => String.fromCharCode(65 + index);

export function HistologyWeeklyRunner({
  week,
  onExit,
}: {
  week: HistologyWeeklyWeek;
  onExit: () => void;
}) {
  const total = week.questions.length;
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState(0);
  const [openText, setOpenText] = useState("");
  const [showReference, setShowReference] = useState(false);
  const [selfVerdict, setSelfVerdict] = useState<SelfVerdict>(null);
  const [done, setDone] = useState(false);

  const question = week.questions[Math.min(index, total - 1)];
  if (!question) return null;

  const correct = question.kind === "choice" ? parseCorrectIndexes(question.answer, question.options.length) : [];
  const multi = correct.length > 1;
  const isCorrect = checked && answersMatch(picked, correct);

  function clearQuestion() {
    setPicked([]);
    setChecked(false);
    setOpenText("");
    setShowReference(false);
    setSelfVerdict(null);
  }

  function toggle(optionIndex: number) {
    if (checked) return;
    setPicked((current) => {
      if (!multi) return [optionIndex];
      const next = current.includes(optionIndex)
        ? current.filter((value) => value !== optionIndex)
        : [...current, optionIndex];
      return next.sort((a, b) => a - b);
    });
  }

  function check() {
    if (checked || !picked.length) return;
    setChecked(true);
    if (answersMatch(picked, correct)) setScore((value) => value + 1);
  }

  function rate(ok: boolean) {
    if (selfVerdict) return;
    setSelfVerdict(ok ? "ok" : "bad");
    if (ok) setScore((value) => value + 1);
  }

  function advance() {
    if (index + 1 >= total) {
      setDone(true);
      return;
    }
    setIndex(index + 1);
    clearQuestion();
  }

  function restart() {
    setDone(false);
    setIndex(0);
    setScore(0);
    clearQuestion();
  }

  return (
    <div className="space-y-3" data-testid="histology-weekly-runner">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">
          Занятие {week.num}
          {week.date_label ? ` · ${week.date_label}` : ""} — {week.lecture_title}
        </p>
        <button
          type="button"
          onClick={onExit}
          data-testid="weekly-exit"
          className="min-h-[44px] rounded-xl border px-3 text-xs font-semibold"
        >
          К списку занятий
        </button>
      </div>

      {done ? (
        <div className="card p-5 text-center" data-testid="histology-weekly-result">
          <p className="text-4xl font-extrabold">
            {score} / {total}
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            верно · {total} {weeklyPlural(total, "вопрос", "вопроса", "вопросов")} занятия
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={restart}
              data-testid="weekly-restart"
              className="min-h-[44px] rounded-xl bg-[var(--primary-solid)] px-4 text-sm font-bold text-[var(--on-primary)]"
            >
              Пройти заново
            </button>
            <button
              type="button"
              onClick={onExit}
              className="min-h-[44px] rounded-xl border px-4 text-sm font-semibold"
            >
              К списку занятий
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-xs text-[var(--muted)]">
            Вопрос {index + 1} из {total} · верно {score}
          </p>
          <div className="card p-4">
            <p className="text-base font-semibold">{question.text}</p>

            {question.kind === "choice" ? (
              <>
                {multi && (
                  <p className="mt-1 text-xs text-[var(--muted)]">Выберите все верные варианты.</p>
                )}
                <div className="mt-3 space-y-2">
                  {question.options.map((option, optionIndex) => {
                    const isPicked = picked.includes(optionIndex);
                    const state = checked
                      ? correct.includes(optionIndex)
                        ? "ok"
                        : isPicked
                          ? "bad"
                          : "idle"
                      : isPicked
                        ? "picked"
                        : "idle";
                    return (
                      <button
                        key={optionIndex}
                        type="button"
                        onClick={() => toggle(optionIndex)}
                        disabled={checked}
                        aria-pressed={isPicked}
                        data-testid={`weekly-option-${optionIndex}`}
                        className={
                          "flex min-h-[46px] w-full items-center gap-2 rounded-xl border px-3 text-left text-sm " +
                          (state === "ok"
                            ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)]"
                            : state === "bad"
                              ? "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]"
                              : state === "picked"
                                ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                                : "border-[var(--border)]")
                        }
                      >
                        <span className="font-bold text-[var(--muted)]">{optionLetter(optionIndex)}</span>
                        <span>{option}</span>
                      </button>
                    );
                  })}
                </div>
                {checked && (
                  <p
                    data-testid="weekly-verdict"
                    className={
                      "mt-2 text-sm font-semibold " +
                      (isCorrect ? "text-[var(--status-ok-fg)]" : "text-[var(--status-critical-fg)]")
                    }
                  >
                    {isCorrect
                      ? "Верно"
                      : `Неверно. Правильные: ${correct
                          .map((value) => `${optionLetter(value)}. ${question.options[value]}`)
                          .join("; ")}`}
                  </p>
                )}
              </>
            ) : (
              <div className="mt-3 space-y-2">
                <textarea
                  value={openText}
                  onChange={(event) => setOpenText(event.target.value)}
                  disabled={showReference}
                  placeholder="Ответьте своими словами — потом сверьтесь с эталоном"
                  className="min-h-[110px] w-full rounded-xl border p-3 text-sm"
                  data-testid="weekly-open-answer"
                />
                {!showReference ? (
                  <button
                    type="button"
                    onClick={() => setShowReference(true)}
                    disabled={openText.trim().length < 3}
                    data-testid="weekly-show-reference"
                    className="min-h-[44px] rounded-xl bg-[var(--primary-solid)] px-4 text-sm font-bold text-[var(--on-primary)] disabled:opacity-40"
                  >
                    Сверить с эталоном
                  </button>
                ) : (
                  <div className="space-y-2">
                    <p
                      data-testid="weekly-reference"
                      className="rounded-xl bg-[var(--surface-muted)] p-2 text-sm text-[var(--on-surface)]"
                    >
                      <span className="font-bold">Эталон: </span>
                      {question.answer}
                    </p>
                    {!selfVerdict && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => rate(true)}
                          data-testid="weekly-self-ok"
                          className="min-h-[44px] rounded-xl border px-4 text-sm font-semibold"
                        >
                          Верно
                        </button>
                        <button
                          type="button"
                          onClick={() => rate(false)}
                          data-testid="weekly-self-bad"
                          className="min-h-[44px] rounded-xl border px-4 text-sm font-semibold"
                        >
                          Неверно
                        </button>
                      </div>
                    )}
                    {selfVerdict && (
                      <p
                        data-testid="weekly-verdict"
                        className={
                          "text-sm font-semibold " +
                          (selfVerdict === "ok"
                            ? "text-[var(--status-ok-fg)]"
                            : "text-[var(--status-critical-fg)]")
                        }
                      >
                        {selfVerdict === "ok" ? "Верно" : "Неверно"}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
              {question.kind === "choice" ? (
                <>
                  <button
                    type="button"
                    onClick={check}
                    disabled={!picked.length || checked}
                    data-testid="weekly-check"
                    className="min-h-[44px] rounded-xl bg-[var(--primary-solid)] px-4 text-sm font-bold text-[var(--on-primary)] disabled:opacity-40"
                  >
                    Проверить
                  </button>
                  <button
                    type="button"
                    onClick={advance}
                    disabled={!checked}
                    data-testid="weekly-next"
                    className="min-h-[44px] rounded-xl border px-4 text-sm font-semibold disabled:opacity-40"
                  >
                    {index + 1 >= total ? "Итог" : "Дальше"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={advance}
                  disabled={!selfVerdict}
                  data-testid="weekly-next"
                  className="min-h-[44px] rounded-xl border px-4 text-sm font-semibold disabled:opacity-40"
                >
                  {index + 1 >= total ? "Итог" : "Дальше"}
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
