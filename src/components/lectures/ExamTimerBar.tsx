"use client";

/** Панель таймера экзамена: выбор лимита, обратный отсчёт, предупреждение,
 *  сообщение об автосдаче. Разметка отделена от логики (useExamTimer). */

import {
  EXAM_LIMIT_MINUTES,
  formatExamClock,
  type ExamTimerStatus,
} from "@/components/lectures/useExamTimer";

export type ExamTimerBarProps = {
  limitMinutes: number;
  remainingSec: number;
  status: ExamTimerStatus;
  warning: boolean;
  /** Текст автосдачи; null — экзамен ещё не истёк. */
  expiredMessage: string | null;
  onLimit: (minutes: number) => void;
  onStart: () => void;
};

export function ExamTimerBar({
  limitMinutes,
  remainingSec,
  status,
  warning,
  expiredMessage,
  onLimit,
  onStart,
}: ExamTimerBarProps) {
  const clockTone =
    status === "expired" || warning
      ? "text-[var(--status-critical-fg)]"
      : "text-slate-900 dark:text-slate-100";

  return (
    <section
      data-testid="exam-timer"
      aria-label="Таймер экзамена"
      className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
    >
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">Лимит времени</div>
          <div className="mt-1 flex flex-wrap gap-2" role="group" aria-label="Лимит времени">
            {EXAM_LIMIT_MINUTES.map((minutes) => (
              <button
                key={minutes}
                type="button"
                aria-pressed={minutes === limitMinutes}
                disabled={status !== "idle"}
                onClick={() => onLimit(minutes)}
                className={
                  "rounded-xl border px-3 py-1.5 text-sm font-semibold transition disabled:opacity-50 " +
                  (minutes === limitMinutes
                    ? "border-indigo-500 bg-indigo-100 text-indigo-900"
                    : "border-[var(--border)] bg-white text-slate-600 hover:border-indigo-300 dark:bg-slate-900 dark:text-slate-300")
                }
              >
                {minutes} мин
              </button>
            ))}
          </div>
        </div>

        <div className="ml-auto text-right">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">Осталось</div>
          <div
            role="timer"
            data-testid="exam-timer-clock"
            aria-label={`Осталось времени: ${formatExamClock(remainingSec)}`}
            className={"text-3xl font-black tabular-nums " + clockTone}
          >
            {formatExamClock(remainingSec)}
          </div>
        </div>
      </div>

      {status === "idle" ? (
        <button type="button" onClick={onStart} className="btn-primary mt-3 px-4 py-2 text-sm">
          Начать экзамен
        </button>
      ) : null}

      {warning ? (
        <p
          data-testid="exam-timer-warning"
          role="status"
          className="mt-3 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2 text-sm font-semibold text-[var(--status-warn-fg)]"
        >
          Осталось 5 минут — допишите ответы. Когда время выйдет, работа сдастся автоматически.
        </p>
      ) : null}

      {expiredMessage ? (
        <p
          data-testid="exam-timer-expired"
          role="status"
          className="mt-3 rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-3 py-2 text-sm font-semibold text-[var(--status-critical-fg)]"
        >
          {expiredMessage}
        </p>
      ) : null}
    </section>
  );
}

export default ExamTimerBar;
