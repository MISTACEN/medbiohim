"use client";

/**
 * Экран голосового звонка с ИИ-тьютором (`docs/VOICE-CALL.md`).
 *
 * Компонент ничего не знает про SpeechRecognition: движок приходит готовым
 * объектом `VoiceCall` из `useVoiceCall`, экран только показывает состояние и
 * зовёт его методы. Поэтому его можно рендерить в тестах с фейковым движком.
 *
 * Оболочка — полноэкранная на телефоне (`fixed inset-0` + safe-area) и
 * карточка по центру на десктопе. Диалоговая обвязка (Escape, Tab-ловушка,
 * возврат фокуса, блокировка прокрутки) берётся из общего `useDialogA11y`,
 * а не пишется заново.
 */
import { useEffect, useId, useRef, type ReactNode } from "react";
import { AlertTriangle, MessageSquare, Mic, MicOff, Square } from "lucide-react";

import type { CallTurn, VoiceCall } from "@/components/tutor/call/engine/types";
import { useDialogA11y } from "@/components/ui/dialogA11y";

import {
  TONE_DOT,
  TONE_TEXT,
  formatDuration,
  isLongTurn,
  statusView,
} from "./status";

/** Сколько последних реплик видно в ленте. */
const VISIBLE_TURNS = 6;

const DEFAULT_ERROR =
  "Не удалось получить доступ к микрофону. Проверьте разрешение в браузере и попробуйте снова.";

export type CallScreenProps = {
  call: VoiceCall;
  title: string;
  hint?: string;
  /** Закрыть экран (вернуться в чат). */
  onClose: () => void;
};

export function CallScreen({ call, title, hint, onClose }: CallScreenProps) {
  const titleId = useId();
  const hintId = useId();
  const feedRef = useRef<HTMLDivElement | null>(null);

  const dialogRef = useDialogA11y<HTMLDivElement>({ open: true, onEscape: onClose });

  const unsupported = !call.supported || call.status === "unsupported";
  const failed = call.status === "error" && !unsupported;
  const view = statusView(call.status, call.muted);
  const turns = call.turns.slice(-VISIBLE_TURNS);
  const pulsing = !unsupported && !failed && !call.muted
    && (call.status === "listening" || call.status === "speaking");

  // Автоскролл: в ленте всегда видна последняя реплика. При
  // prefers-reduced-motion прокрутка мгновенная, без «догоняющей» анимации.
  useEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    const reduce = typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (typeof feed.scrollTo === "function" && !reduce) {
      feed.scrollTo({ top: feed.scrollHeight, behavior: "smooth" });
    } else {
      feed.scrollTop = feed.scrollHeight;
    }
  }, [call.turns.length, call.interim]);

  const finish = () => {
    // Экран обязан закрыться, даже если движок бросит при остановке:
    // иначе студент останется в модальном окне без выхода.
    try {
      call.stop();
    } finally {
      onClose();
    }
  };

  /** Оболочка диалога: одна и та же для звонка, ошибки и плашки unsupported. */
  const shell = (children: ReactNode) => (
    <div data-motion="none" className="fixed inset-0 z-[70] bg-black/50 sm:grid sm:place-items-center sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={!unsupported && hint ? hintId : undefined}
        tabIndex={-1}
        className="flex h-full w-full flex-col overflow-hidden bg-[var(--background)] focus:outline-none sm:h-auto sm:max-h-[min(92dvh,44rem)] sm:w-[min(34rem,100%)] sm:rounded-3xl sm:border sm:border-[var(--border)] sm:bg-[var(--card)] sm:shadow-2xl"
      >
        <div className="flex h-full min-h-0 flex-col pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:pb-4 sm:pt-4">
          {children}
        </div>
      </div>
    </div>
  );

  const header = (
    <header className="flex items-start justify-between gap-3 px-5">
      <div className="min-w-0">
        <h2 id={titleId} className="truncate text-base font-bold text-[var(--text)]">{title}</h2>
        {hint ? (
          <p id={hintId} className="mt-0.5 line-clamp-2 text-xs text-[var(--muted)]">{hint}</p>
        ) : null}
      </div>
      {/* «Свернуть в чат» не завершает звонок: движок живёт в родителе,
          поэтому экран просто закрывается. «Завершить» ниже останавливает его. */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Свернуть в чат"
        className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-2 rounded-xl px-2 text-[var(--muted)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary)]"
      >
        <MessageSquare className="h-5 w-5" aria-hidden="true" />
        <span className="hidden text-xs font-semibold sm:inline">Свернуть в чат</span>
      </button>
    </header>
  );

  if (unsupported) {
    return shell(
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <AlertTriangle className="h-10 w-10 text-[var(--status-warn-fg)]" aria-hidden="true" />
        {/* Заголовок несёт `titleId`: без него `aria-labelledby` диалога
            ссылался бы в пустоту и скринридер объявлял окно без имени. */}
        <h2 id={titleId} className="text-lg font-bold text-[var(--text)]">Голосовой звонок недоступен</h2>
        <p className="text-sm text-[var(--muted)]">
          Браузер не поддерживает голосовой звонок — откройте MEDBIOHIM в Chrome или Edge на
          телефоне или компьютере. Либо продолжайте текстом: переписка сохранится в обычном чате.
        </p>
        <button
          type="button"
          data-dialog-autofocus
          onClick={onClose}
          className="btn-primary mt-2 min-h-[44px] w-full sm:w-auto"
        >
          Продолжить текстом
        </button>
      </div>,
    );
  }

  return shell(
    <>
      {header}

      <div className="px-5 pt-5 text-center">
        <div role="status" aria-live="polite" className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            data-testid="call-status-dot"
            className={[
              "h-2.5 w-2.5 rounded-full",
              TONE_DOT[view.tone],
              pulsing ? "animate-pulse motion-reduce:animate-none" : "",
            ].filter(Boolean).join(" ")}
          />
          <span data-tone={view.tone} className={"text-2xl font-extrabold tracking-tight sm:text-3xl " + TONE_TEXT[view.tone]}>
            {view.label}
          </span>
        </div>
        <div className="mt-1 text-sm font-semibold tabular-nums text-[var(--muted)]" data-testid="call-timer">
          {formatDuration(call.seconds)}
        </div>
        {/* Место под промежуточный текст зарезервировано: иначе лента и кнопки
            прыгают на каждой распознанной букве. */}
        <p
          data-testid="call-interim"
          aria-live="off"
          className="mt-3 line-clamp-2 min-h-[2.5rem] text-sm leading-5 text-[var(--muted)]"
        >
          {call.interim || "\u00A0"}
        </p>
      </div>

      {failed ? (
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto px-5">
          <div
            role="alert"
            className="rounded-2xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-4 text-left"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--status-critical-fg)]">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              Звонок прервался
            </div>
            <p className="mt-2 break-words text-sm text-[var(--text)]">{call.error ?? DEFAULT_ERROR}</p>
            <p className="mt-2 text-xs text-[var(--muted)]">
              Разрешите доступ к микрофону: значок замка в адресной строке → «Микрофон» → «Разрешить».
            </p>
          </div>
        </div>
      ) : (
        <div ref={feedRef} data-testid="call-feed" className="mt-3 min-h-0 flex-1 overflow-y-auto px-5">
          <ul role="log" aria-live="off" aria-label="Последние реплики" className="flex flex-col gap-2 pb-2">
            {turns.length === 0 ? (
              <li className="py-6 text-center text-sm text-[var(--muted)]">
                Скажите первое слово — тьютор ответит голосом.
              </li>
            ) : null}
            {turns.map((turn) => <TurnRow key={turn.id} turn={turn} />)}
          </ul>
        </div>
      )}

      <footer className="mt-3 flex flex-col gap-2 px-5">
        {failed ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" data-dialog-autofocus onClick={call.start} className="btn-primary min-h-[44px] flex-1">
              Повторить
            </button>
            <button type="button" onClick={finish} className="btn-danger min-h-[44px] flex-1">
              Завершить
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                data-dialog-autofocus
                onClick={call.toggleMute}
                aria-pressed={!call.muted}
                aria-label={call.muted ? "Включить микрофон" : "Выключить микрофон"}
                className={[
                  "inline-flex min-h-[64px] min-w-[64px] items-center justify-center rounded-full border shadow-sm",
                  call.muted
                    ? "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]"
                    : "border-transparent bg-[var(--primary)] text-[var(--status-solid-ink)]",
                ].join(" ")}
              >
                {call.muted
                  ? <MicOff className="h-6 w-6" aria-hidden="true" />
                  : <Mic className="h-6 w-6" aria-hidden="true" />}
              </button>
              <span className="text-xs font-semibold text-[var(--muted)]">Микрофон</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {call.status === "speaking" ? (
                <button
                  type="button"
                  onClick={call.interrupt}
                  className="btn-secondary inline-flex min-h-[44px] flex-1 items-center justify-center gap-2"
                >
                  <Square className="h-4 w-4" aria-hidden="true" />
                  Прервать чтение
                </button>
              ) : null}
              <button type="button" onClick={finish} className="btn-danger min-h-[44px] flex-1">
                Завершить
              </button>
            </div>
          </>
        )}
      </footer>
    </>,
  );
}

function TurnRow({ turn }: { turn: CallTurn }) {
  const mine = turn.role === "user";
  const long = isLongTurn(turn);
  return (
    <li className={"flex flex-col " + (mine ? "items-end text-right" : "items-start text-left")}>
      <span className="mb-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">
        {mine ? "Вы" : "Тьютор"}
      </span>
      <p
        className={[
          "line-clamp-6 max-w-[92%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm text-[var(--text)]",
          mine ? "bg-[var(--primary-soft)]" : "bg-[var(--status-neutral-bg)]",
        ].join(" ")}
      >
        {turn.text}
      </p>
      {long ? (
        <span className="mt-1 text-[11px] font-semibold text-[var(--status-warn-fg)]">
          длинный ответ — открой в чате
        </span>
      ) : null}
    </li>
  );
}
