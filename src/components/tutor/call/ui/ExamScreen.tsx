"use client";

/**
 * Экран режима «Экзаменатор» — `docs/ORAL-EXAM.md`.
 *
 * Тот же полноэкранный каркас, что у `CallScreen` (мобильный `fixed inset-0` +
 * safe-area, карточка по центру на десктопе, `role="dialog"`, Escape, ловушка
 * фокуса через `useDialogA11y`), но содержание другое: вопрос коллоквиума,
 * прогресс, вердикт и навигация по вопросам.
 *
 * Экран не знает ни про SpeechRecognition, ни про сеть: он получает
 * `ExamController` (см. `exam.ts`) и только зовёт его действия. Поэтому его
 * можно рендерить в тестах с фейковым контроллером и без движка.
 *
 * Два режима ответа (`docs/ORAL-EXAM.md`, «Режимы ответа»):
 *  - `record` — большая кнопка «Ответить»: тап начал запись, второй тап
 *    отправил её;
 *  - `stream` — экран слушает непрерывно, кнопки ответа нет, только индикатор:
 *    конец ответа движок определяет по паузе.
 */
import { useEffect, useId, useState, type ReactNode } from "react";
import {
  CheckCircle2,
  HelpCircle,
  Loader2,
  MessageSquare,
  Mic,
  Repeat2,
  Send,
  SkipForward,
  Square,
} from "lucide-react";

import { useDialogA11y } from "@/components/ui/dialogA11y";

import {
  QUESTION_PREVIEW_CHARS,
  VERDICT_VIEW,
  VISIBLE_TURNS,
  clampBySentences,
  examSummary,
  normalizeExam,
  phaseView,
  questionProgress,
  verdictView,
  type ExamSource,
  type ExamTone,
  type ExamTurn,
} from "./exam";
import { TONE_DOT } from "./status";

export type ExamScreenProps = {
  exam: ExamSource;
  /** Закрыть экзамен (вернуться к вопросам/чату). */
  onClose: () => void;
  /** Заголовок карточки; по умолчанию — «Экзаменатор». */
  title?: string;
  /** Подзаголовок: предмет, раздел. */
  hint?: string;
};

/** `data-dialog-autofocus` — ровно одному элементу; пустой объект иначе. */
function autofocus(on: boolean): { "data-dialog-autofocus"?: true } {
  return on ? { "data-dialog-autofocus": true } : {};
}

const SPEECH_TEXT: Record<ExamTone, string> = {
  ok: "text-[var(--status-ok-fg)]",
  warn: "text-[var(--status-warn-fg)]",
  critical: "text-[var(--status-critical-fg)]",
  info: "text-[var(--status-info-fg)]",
  neutral: "text-[var(--status-neutral-fg)]",
  pending: "text-[var(--status-pending-fg)]",
};

export function ExamScreen({ exam, onClose, title = "Экзаменатор", hint }: ExamScreenProps) {
  const titleId = useId();
  const hintId = useId();
  const questionId = useId();
  const [expanded, setExpanded] = useState(false);

  const dialogRef = useDialogA11y<HTMLDivElement>({ open: true, onEscape: onClose });

  // Экран принимает и свой контроллер, и `useOralExam` — см. `normalizeExam`.
  const view = normalizeExam(exam);

  const question = view.question;
  const questionKey = question.id ?? String(question.number);
  // Новый вопрос — снова компактная карточка: иначе «показать полностью» с
  // прошлого вопроса оставил бы следующий развёрнутым.
  useEffect(() => {
    setExpanded(false);
  }, [questionKey]);

  const done = Boolean(view.done);
  const verdict = verdictView(view.verdict);
  const status = phaseView(view.phase);
  const summary = examSummary(view.results, question.total);
  const turns = (view.turns ?? []).slice(-VISIBLE_TURNS);
  const feedback = view.feedback ? clampBySentences(view.feedback) : "";
  const lastTurn = turns.length > 0 ? turns[turns.length - 1] : null;
  // Движок обычно кладёт обратную связь репликой экзаменатора; отдельный
  // блок рисуем, только если её там ещё нет, — иначе она задвоится.
  const showFeedback = Boolean(feedback) && lastTurn?.text !== view.feedback;
  const isRecord = (view.mode ?? "stream") === "record";
  const recording = Boolean(view.recording);
  const checking = view.phase === "checking";
  const canNext = Boolean(verdict) && !done;
  const longQuestion = question.text.length > QUESTION_PREVIEW_CHARS;
  const pulsing = view.phase === "listening" || view.phase === "speaking" || recording;

  const run = (action?: () => void) => () => {
    action?.();
  };

  /** Оболочка диалога — дословно та же геометрия, что у `CallScreen`. */
  const shell = (children: ReactNode) => (
    <div data-motion="none" className="fixed inset-0 z-[70] overscroll-contain bg-black/50 sm:grid sm:place-items-center sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={hint ? hintId : undefined}
        tabIndex={-1}
        data-testid="exam-screen"
        className="flex h-full min-h-0 w-full flex-col overflow-hidden overscroll-contain bg-[var(--background)] focus:outline-none sm:h-[min(88dvh,44rem)] sm:max-h-[min(92dvh,44rem)] sm:w-[min(34rem,100%)] sm:rounded-3xl sm:border sm:border-[var(--border)] sm:bg-[var(--card)] sm:shadow-2xl"
      >
        <div className="flex h-full min-h-0 flex-col pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] [@media(max-height:520px)]:pb-[max(0.5rem,env(safe-area-inset-bottom))] [@media(max-height:520px)]:pt-[max(0.5rem,env(safe-area-inset-top))] sm:pb-4 sm:pt-4">
          {children}
        </div>
      </div>
    </div>
  );

  const header = (
    <header className="flex shrink-0 items-start justify-between gap-3 px-5 [@media(max-height:520px)]:px-3">
      <div className="min-w-0">
        <h2 id={titleId} className="truncate text-base font-bold text-[var(--text)]">{title}</h2>
        {hint ? (
          <p id={hintId} className="mt-0.5 line-clamp-2 text-xs text-[var(--muted)] [@media(max-height:520px)]:line-clamp-1">{hint}</p>
        ) : null}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Свернуть в чат"
        className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-2 rounded-xl px-2 text-[var(--muted)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary)]"
      >
        <MessageSquare className="h-5 w-5" aria-hidden="true" />
        <span className="hidden text-xs font-semibold sm:inline">Свернуть</span>
      </button>
    </header>
  );

  if (done) {
    return shell(
      <>
        {header}
        <div className="mt-4 flex min-h-0 flex-1 flex-col px-5">
          <div className="shrink-0 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-[var(--status-ok-fg)]" aria-hidden="true" />
            <p data-testid="exam-summary" className="mt-2 text-xl font-extrabold tracking-tight text-[var(--text)]">
              {summary.text}
            </p>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {summary.wrong.length > 0
                ? "Ниже — вопросы, где ответ не зачли. Вернитесь к ним, когда будет время."
                : "Ошибок нет: все вопросы закрыты верно."}
            </p>
          </div>

          <div className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {summary.wrong.length > 0 ? (
              <ul data-testid="exam-wrong-list" aria-label="Неверные ответы" className="flex flex-col gap-2 pb-2">
                {summary.wrong.map((result) => {
                  const badge = VERDICT_VIEW[result.verdict];
                  return (
                    <li
                      key={result.questionId ?? String(result.number)}
                      data-testid={"exam-wrong-" + result.number}
                      className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-[var(--text)]">Вопрос {result.number}</span>
                        <p className="mt-0.5 line-clamp-2 break-words text-sm text-[var(--muted)]">{result.question}</p>
                      </div>
                      <span className={"shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold " + badge.className}>
                        {badge.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>

          <div className="mt-3 flex shrink-0 flex-col gap-2">
            <button
              type="button"
              data-testid="exam-restart"
              onClick={run(view.restart)}
              className="btn-primary min-h-[44px] w-full"
              {...autofocus(true)}
            >
              Пройти ещё раз
            </button>
            <button
              type="button"
              data-testid="exam-back"
              onClick={onClose}
              className="btn-secondary min-h-[44px] w-full"
            >
              Вернуться к вопросам
            </button>
          </div>
        </div>
      </>,
    );
  }

  return shell(
    <>
      {header}

      {/* Карточка вопроса: номер и текст. Длинный вопрос режется шестью
          строками — иначе он съедает ленту и кнопки на телефоне. */}
      <section
        aria-labelledby={questionId}
        className="mt-3 shrink-0 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 [@media(max-height:520px)]:mt-1 [@media(max-height:520px)]:py-2"
      >
        <div className="flex items-baseline justify-between gap-2">
          <span data-testid="exam-progress" className="text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">
            {questionProgress(question)}
          </span>
          {question.section ? (
            <span className="truncate text-[11px] font-semibold text-[var(--muted)]">{question.section}</span>
          ) : null}
        </div>
        <p
          id={questionId}
          data-testid="exam-question"
          className={[
            "mt-2 whitespace-pre-wrap break-words text-[15px] font-semibold leading-6 text-[var(--text)]",
            expanded ? "" : "line-clamp-6",
          ].join(" ")}
        >
          {question.text}
        </p>
        {longQuestion ? (
          <button
            type="button"
            data-testid="exam-toggle-question"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
            className="mt-1 inline-flex min-h-[44px] items-center text-xs font-semibold text-[var(--primary)] underline underline-offset-2"
          >
            {expanded ? "Свернуть" : "Показать полностью"}
          </button>
        ) : null}
      </section>

      {/* Статус словами + вердикт бейджем: студент смотрит на телефон сбоку. */}
      <div className="mt-3 flex shrink-0 flex-wrap items-center justify-center gap-2 px-5 [@media(max-height:520px)]:mt-1">
        <div
          data-testid="exam-status"
          role="status"
          aria-live="polite"
          className="inline-flex items-center gap-2"
        >
          <span
            aria-hidden="true"
            data-testid="exam-status-dot"
            className={[
              "h-2.5 w-2.5 rounded-full",
              TONE_DOT[status.tone],
              pulsing ? "animate-pulse motion-reduce:animate-none" : "",
            ].filter(Boolean).join(" ")}
          />
          <span data-tone={status.tone} className={"text-lg font-extrabold tracking-tight " + SPEECH_TEXT[status.tone]}>
            {status.label}
          </span>
        </div>
        {verdict ? (
          <span
            data-testid="exam-verdict"
            data-verdict={verdict.value}
            data-tone={verdict.tone}
            className={"rounded-full border px-2.5 py-1 text-xs font-bold " + verdict.className}
          >
            {verdict.label}
          </span>
        ) : null}
      </div>

      <p
        data-testid="exam-interim"
        aria-live="off"
        className="mt-1 line-clamp-2 min-h-[1.5rem] shrink-0 px-5 text-center text-sm leading-5 text-[var(--muted)]"
      >
        {view.interim || "\u00A0"}
      </p>

      {view.hintText ? (
        <p
          data-testid="exam-hint-text"
          className="mx-5 mt-1 shrink-0 rounded-xl border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-3 py-2 text-sm text-[var(--text)]"
        >
          <span className="font-bold text-[var(--status-info-fg)]">Подсказка: </span>
          {view.hintText}
        </p>
      ) : null}

      <div
        data-testid="exam-feed"
        className="mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 [@media(max-height:520px)]:mt-1 [@media(max-height:520px)]:max-h-[11dvh] [@media(max-height:520px)]:flex-none"
      >
        <ul role="log" aria-live="off" aria-label="Последние реплики" className="flex flex-col gap-2 pb-2">
          {turns.length === 0 && !showFeedback ? (
            <li className="py-6 text-center text-sm text-[var(--muted)]">
              Экзаменатор читает вопрос — ответьте вслух, когда он замолчит.
            </li>
          ) : null}
          {turns.map((turn) => <ExamTurnRow key={turn.id} turn={turn} />)}
          {showFeedback ? (
            <li data-testid="exam-feedback" className="flex flex-col items-start text-left">
              <span className="mb-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">Экзаменатор</span>
              <p className="max-w-[92%] whitespace-pre-wrap break-words rounded-2xl bg-[var(--status-neutral-bg)] px-3 py-2 text-sm text-[var(--text)]">
                {feedback}
              </p>
            </li>
          ) : null}
        </ul>
      </div>

      <footer className="mt-3 shrink-0 px-5 [@media(max-height:520px)]:mt-1 [@media(max-height:520px)]:px-3">
        <div className="flex flex-col gap-2">
          {isRecord ? (
            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                data-testid="exam-answer"
                onClick={run(view.answer)}
                disabled={checking}
                aria-label={recording ? "Отправить ответ" : "Ответить"}
                aria-busy={checking || undefined}
                className={[
                  "inline-flex h-[76px] w-[76px] min-h-[72px] min-w-[72px] touch-manipulation select-none items-center justify-center rounded-full border shadow-lg transition disabled:opacity-60",
                  recording
                    ? "border-transparent bg-[var(--status-critical-fg)] text-[var(--status-solid-ink)]"
                    : "border-transparent bg-[var(--primary)] text-[var(--status-solid-ink)]",
                ].join(" ")}
                {...autofocus(!checking)}
              >
                {checking ? (
                  <Loader2 className="h-7 w-7 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : recording ? (
                  <Send className="h-7 w-7" aria-hidden="true" />
                ) : (
                  <Mic className="h-7 w-7" aria-hidden="true" />
                )}
              </button>
              <span aria-hidden="true" className="text-[11px] font-semibold text-[var(--muted)]">
                {recording ? "Готово" : "Ответить"}
              </span>
            </div>
          ) : (
            <div
              data-testid="exam-listening"
              aria-live="off"
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-3"
            >
              <span
                aria-hidden="true"
                className={[
                  "h-2.5 w-2.5 rounded-full bg-[var(--status-ok-fg)]",
                  view.phase === "listening" ? "animate-pulse motion-reduce:animate-none" : "",
                ].filter(Boolean).join(" ")}
              />
              <span className="text-sm font-bold text-[var(--status-ok-fg)]">Слушаю непрерывно</span>
            </div>
          )}

          {/* «Дальше» — только после вердикта: пока проверки нет, идти некуда.
              «Подсказка» доступна по запросу, в том числе до ответа. */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="exam-repeat"
              onClick={run(view.repeat)}
              className="btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 px-2 text-xs sm:text-sm"
              {...autofocus(!isRecord || checking)}
            >
              <Repeat2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              Повторить вопрос
            </button>
            <button
              type="button"
              data-testid="exam-hint"
              onClick={run(view.hint)}
              className="btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 px-2 text-xs sm:text-sm"
            >
              <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              Подсказка
            </button>
            <button
              type="button"
              data-testid="exam-next"
              onClick={run(view.next)}
              disabled={!canNext}
              className="btn-primary inline-flex min-h-[44px] items-center justify-center gap-1.5 px-2 text-xs disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
            >
              <SkipForward className="h-4 w-4 shrink-0" aria-hidden="true" />
              Дальше
            </button>
            <button
              type="button"
              data-testid="exam-stop"
              onClick={run(view.stop)}
              className="btn-danger inline-flex min-h-[44px] items-center justify-center gap-1.5 px-2 text-xs sm:text-sm"
            >
              <Square className="h-4 w-4 shrink-0" aria-hidden="true" />
              Завершить
            </button>
          </div>
        </div>
      </footer>
    </>,
  );
}

/** Реплика ленты: только экзаменатор и студент, без таблиц и простыней. */
function ExamTurnRow({ turn }: { turn: ExamTurn }) {
  const mine = turn.role === "student";
  const text = mine ? turn.text : clampBySentences(turn.text);
  return (
    <li className={"flex flex-col " + (mine ? "items-end text-right" : "items-start text-left")}>
      <span className="mb-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">
        {mine ? "Вы" : "Экзаменатор"}
      </span>
      <p
        className={[
          "max-w-[92%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm text-[var(--text)]",
          mine ? "bg-[var(--primary-soft)]" : "bg-[var(--status-neutral-bg)]",
        ].join(" ")}
      >
        {text}
      </p>
    </li>
  );
}
