"use client";

/**
 * Экран голосового звонка с ИИ-тьютором (`docs/VOICE-CALL.md`,
 * `docs/VOICE-CALL-MOBILE.md`).
 *
 * Компонент ничего не знает про SpeechRecognition: движок приходит готовым
 * объектом `VoiceCall` из `useVoiceCall`, экран только показывает состояние и
 * зовёт его методы. Поэтому его можно рендерить в тестах с фейковым движком.
 *
 * Два режима, один экран:
 *  - `stream` — непрерывное распознавание, текущие кнопки; на тач-устройстве
 *    добавляется «Перебить», потому что голосом на Android перебивать нельзя;
 *  - `record` — большая кнопка «Говорить» в зоне большого пальца: тап начать,
 *    второй тап отправить, «Отменить» — выбросить реплику.
 *
 * Оболочка — полноэкранная на телефоне (`fixed inset-0` + safe-area) и
 * карточка по центру на десктопе. Диалоговая обвязка (Escape, Tab-ловушка,
 * возврат фокуса, блокировка прокрутки) берётся из общего `useDialogA11y`.
 */
import { useEffect, useId, useRef, type ReactNode } from "react";
import {
  AlertTriangle,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Square,
} from "lucide-react";

import type { CallTurn, VoiceCall } from "@/components/tutor/call/engine/types";
import { useDialogA11y } from "@/components/ui/dialogA11y";

import { useCoarsePointer, useRecordingSeconds, useRussianVoice } from "./device";
import { RECORD_LIMIT_S, callMode, isRecording, modeNote } from "./mode";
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

/** Инструкция для `permission: "denied"` — студент должен найти её без догадок. */
const PERMISSION_HELP =
  "Разрешите микрофон в настройках браузера: значок замка в адресной строке → «Микрофон» → «Разрешить».";

const VOICE_FALLBACK_NOTE =
  "Нет русского голоса — голос системы может звучать непривычно.";

export type CallScreenProps = {
  call: VoiceCall;
  title: string;
  hint?: string;
  /** Закрыть экран (вернуться в чат). */
  onClose: () => void;
};

/**
 * `[@media(max-height:520px)]` вместо `landscape:`: на десктопе 1440×900 окно
 * тоже «landscape», и правило `flex-none` у ленты ломало карточку — футер
 * вставал посередине. Ужимаем только низкие экраны (телефон боком).
 *
 * Карточка на десктопе имеет ЯВНУЮ высоту (`sm:h-[...]`), а не `h-auto`:
 * с auto родитель растягивался по контенту, `overflow-hidden` обрезал низ
 * вместе с кнопками, и в ландшафте телефона «Отправить» уезжала за экран
 * (проверено в браузере 844×390: кнопка кончалась на 382 при карточке до 373).
 * С фиксированной высотой лента реплик скроллится, футер всегда на месте.
 */
export function CallScreen({ call, title, hint, onClose }: CallScreenProps) {
  const titleId = useId();
  const hintId = useId();
  const feedRef = useRef<HTMLDivElement | null>(null);

  const dialogRef = useDialogA11y<HTMLDivElement>({ open: true, onEscape: onClose });

  // Поля движка читаются напрямую: он объявляет режим, разрешение, запись и
  // наличие русского голоса (см. `engine/types.ts`).
  const mode = callMode(call);
  const recording = isRecording(call);
  const denied = call.permission === "denied";

  const coarse = useCoarsePointer();
  const systemVoiceRu = useRussianVoice();
  // Движок знает про голоса точнее (он их и выбирает) — его слово важнее.
  const voiceRu = typeof call.voiceRu === "boolean" ? call.voiceRu : systemVoiceRu;
  const recordSeconds = useRecordingSeconds(recording);

  const unsupported = !call.supported || call.status === "unsupported";
  // Отказ в микрофоне показываем отдельной плашкой с инструкцией, а не «звонок прервался».
  const failed = call.status === "error" && !unsupported && !denied;
  const speaking = call.status === "speaking";
  const thinking = call.status === "thinking";
  const view = statusView(call.status, call.muted);
  const turns = call.turns.slice(-VISIBLE_TURNS);
  const pulsing = recording
    || (!unsupported && !failed && !call.muted && (call.status === "listening" || speaking));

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

  /** «Повторить» после отказа: движок перезапускает микрофон сам. */
  const retry = () => {
    if (call.retry) call.retry();
    else call.start();
  };

  /**
   * «Отменить» выбрасывает запись без отправки: движок отдаёт `cancelTurn()`,
   * который чистит MediaRecorder и не зовёт распознавание. `stopTurn` — только
   * запасной путь для движка без отмены (старые сборки, тестовые фейки).
   */
  const cancelRecord = () => {
    if (call.cancelTurn) call.cancelTurn();
    else call.stopTurn();
  };

  /** Главная кнопка record-режима: начать → отправить → перебить → думаю. */
  const talk = (() => {
    if (recording) {
      return { label: "Отправить", caption: "Отправить", disabled: false, onPress: () => call.stopTurn() };
    }
    if (speaking) {
      return { label: "Перебить", caption: "Перебить", disabled: false, onPress: () => call.interrupt() };
    }
    if (thinking) {
      return { label: "Думаю", caption: "Думаю…", disabled: true, onPress: () => {} };
    }
    return {
      label: "Говорить",
      caption: "Говорить",
      disabled: denied,
      onPress: () => {
        void call.startTurn();
      },
    };
  })();

  /** «Повторить» + «Завершить» — общий низ для ошибки в обоих режимах. */
  const errorActions = (
    <div className="flex flex-wrap gap-2">
      <button type="button" data-dialog-autofocus onClick={retry} className="btn-primary min-h-[44px] flex-1">
        Повторить
      </button>
      <button type="button" onClick={finish} className="btn-danger min-h-[44px] flex-1">
        Завершить
      </button>
    </div>
  );

  /** Оболочка диалога: одна и та же для звонка, ошибки и плашки unsupported. */
  const shell = (children: ReactNode) => (
    <div data-motion="none" className="fixed inset-0 z-[70] overscroll-contain bg-black/50 sm:grid sm:place-items-center sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={!unsupported && hint ? hintId : undefined}
        tabIndex={-1}
        className="flex h-full min-h-0 w-full flex-col overflow-hidden overscroll-contain bg-[var(--background)] focus:outline-none sm:h-[min(88dvh,44rem)] sm:max-h-[min(92dvh,44rem)] sm:w-[min(34rem,100%)] sm:rounded-3xl sm:border sm:border-[var(--border)] sm:bg-[var(--card)] sm:shadow-2xl"
      >
        {/* safe-area сверху и снизу: на iPhone кнопки не уезжают под чёлку и
            домашний индикатор. В ландшафте отступы меньше — высота в дефиците. */}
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
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto overscroll-contain px-6 text-center">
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

      <div className="shrink-0 px-5 pt-5 text-center [@media(max-height:520px)]:pt-1">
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
          <span data-tone={view.tone} className={"text-2xl font-extrabold tracking-tight sm:text-3xl [@media(max-height:520px)]:text-xl " + TONE_TEXT[view.tone]}>
            {view.label}
          </span>
        </div>
        <div className="mt-1 text-sm font-semibold tabular-nums text-[var(--muted)]" data-testid="call-timer">
          {formatDuration(call.seconds)}
        </div>
        {/* Пометка режима: «Слушаю непрерывно» или «Нажмите и говорите». */}
        <p data-testid="call-mode-note" className="mt-1 text-xs font-semibold text-[var(--muted)]">
          {modeNote(mode)}
        </p>
        {!voiceRu ? (
          <p data-testid="call-voice-note" className="mt-1 text-xs font-semibold text-[var(--status-warn-fg)]">
            {VOICE_FALLBACK_NOTE}
          </p>
        ) : null}
        {/* Место под промежуточный текст зарезервировано: иначе лента и кнопки
            прыгают на каждой распознанной букве. */}
        <p
          data-testid="call-interim"
          aria-live="off"
          className="mt-2 line-clamp-2 min-h-[2.5rem] text-sm leading-5 text-[var(--muted)]"
        >
          {call.interim || "\u00A0"}
        </p>
      </div>

      {denied ? (
        <div data-testid="call-denied" className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 [@media(max-height:520px)]:mt-1">
          <div
            role="alert"
            className="rounded-2xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-4 text-left"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--status-warn-fg)]">
              <MicOff className="h-4 w-4" aria-hidden="true" />
              Микрофон запрещён
            </div>
            <p className="mt-2 break-words text-sm text-[var(--text)]">{PERMISSION_HELP}</p>
            {call.error ? (
              <p className="mt-2 break-words text-xs text-[var(--muted)]">{call.error}</p>
            ) : null}
            <button
              type="button"
              onClick={retry}
              className="btn-primary mt-3 min-h-[44px] w-full"
            >
              Повторить
            </button>
          </div>
        </div>
      ) : failed ? (
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5">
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
        <div
          ref={feedRef}
          data-testid="call-feed"
          className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 [@media(max-height:520px)]:mt-1 [@media(max-height:520px)]:max-h-[11dvh] [@media(max-height:520px)]:flex-none"
        >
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

      <footer className="mt-3 shrink-0 px-5 [@media(max-height:520px)]:mt-1 [@media(max-height:520px)]:px-3">
              {/* Отказ чата/распознавания не обрывает звонок — но и не должен молчать:
                  раньше текст ошибки оставался только в состоянии хука, и студент
                  слышал тишину, не понимая, что ответа не будет. */}
              {!failed && !unsupported && !denied && call.error ? (
                <p
                  role="alert"
                  data-testid="call-notice"
                  className="mb-2 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2 text-xs text-[var(--status-warn-fg)]"
                >
                  {call.error}
                </p>
              ) : null}
              {mode === "record" && failed ? (
          // Сервер не распознал запись — главная кнопка бесполезна, нужна новая попытка.
          errorActions
        ) : mode === "record" ? (
          <div className="flex flex-col gap-2">
            {/* Кнопки в один ряд: «Завершить» — слева, большая кнопка — по
                центру в зоне большого пальца, «Отменить» — справа. */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <button
                type="button"
                onClick={finish}
                className="btn-danger min-h-[44px] w-full px-2 text-xs sm:text-sm"
              >
                Завершить
              </button>

              <div className="relative flex flex-col items-center">
                {recording ? (
                  <span
                    aria-hidden="true"
                    data-testid="call-recording-pulse"
                    className="pointer-events-none absolute -inset-1 rounded-full bg-[var(--primary)] opacity-30 animate-ping motion-reduce:animate-none"
                  />
                ) : null}
                <button
                  type="button"
                  data-dialog-autofocus
                  data-testid="call-talk"
                  onClick={talk.onPress}
                  disabled={talk.disabled}
                  aria-label={talk.label}
                  aria-busy={thinking || undefined}
                  className={[
                    "relative inline-flex h-[76px] w-[76px] min-h-[72px] min-w-[72px] touch-manipulation select-none items-center justify-center rounded-full border shadow-lg transition disabled:opacity-60",
                    "[@media(max-height:520px)]:h-[72px] [@media(max-height:520px)]:w-[72px]",
                    recording
                      ? "border-transparent bg-[var(--status-critical-fg)] text-[var(--status-solid-ink)]"
                      : speaking
                        ? "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info-fg)]"
                        : thinking
                          ? "border-[var(--status-pending-border)] bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]"
                          : "border-transparent bg-[var(--primary)] text-[var(--status-solid-ink)]",
                  ].join(" ")}
                >
                  {recording ? (
                    <Send className="h-7 w-7" aria-hidden="true" />
                  ) : speaking ? (
                    <Square className="h-7 w-7" aria-hidden="true" />
                  ) : thinking ? (
                    <Loader2 className="h-7 w-7 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  ) : (
                    <Mic className="h-7 w-7" aria-hidden="true" />
                  )}
                </button>
                <span aria-hidden="true" className="mt-1 text-[11px] font-semibold text-[var(--muted)]">
                  {talk.caption}
                </span>
              </div>

              {recording ? (
                <button
                  type="button"
                  onClick={cancelRecord}
                  className="btn-secondary min-h-[44px] w-full px-2 text-xs"
                >
                  Отменить
                </button>
              ) : (
                // Пустая колонка держит большую кнопку по центру сетки.
                <span aria-hidden="true" className="min-h-[44px]" />
              )}
            </div>
            {/* Таймер реплики: место зарезервировано, чтобы экран не прыгал. */}
            <p
              data-testid="call-record-timer"
              className="min-h-[1.25rem] text-center text-xs font-semibold tabular-nums text-[var(--muted)]"
            >
              {recording ? `${formatDuration(recordSeconds)} · до ${RECORD_LIMIT_S} с` : "\u00A0"}
            </p>
          </div>
        ) : failed ? (
          errorActions
        ) : (
          <div className="flex flex-col gap-2 [@media(max-height:520px)]:flex-row [@media(max-height:520px)]:items-center [@media(max-height:520px)]:justify-between">
            <div className="flex flex-col items-center gap-1 [@media(max-height:520px)]:flex-row [@media(max-height:520px)]:gap-2">
              <button
                type="button"
                data-dialog-autofocus
                onClick={call.toggleMute}
                aria-pressed={!call.muted}
                aria-label={call.muted ? "Включить микрофон" : "Выключить микрофон"}
                className={[
                  "inline-flex min-h-[64px] min-w-[64px] items-center justify-center rounded-full border shadow-sm touch-manipulation",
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
            <div className="flex flex-wrap gap-2 [@media(max-height:520px)]:flex-1 [@media(max-height:520px)]:justify-end">
              {speaking ? (
                <button
                  type="button"
                  onClick={call.interrupt}
                  className="btn-secondary inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 [@media(max-height:520px)]:flex-none"
                >
                  <Square className="h-4 w-4" aria-hidden="true" />
                  Прервать чтение
                </button>
              ) : null}
              {/* На телефоне голосом не перебить: Android глушит микрофон во
                  время синтеза, поэтому перебивание — кнопкой. */}
              {speaking && coarse ? (
                <button
                  type="button"
                  onClick={call.interrupt}
                  className="btn-secondary inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 [@media(max-height:520px)]:flex-none"
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  Перебить
                </button>
              ) : null}
              <button type="button" onClick={finish} className="btn-danger min-h-[44px] flex-1 [@media(max-height:520px)]:flex-none">
                Завершить
              </button>
            </div>
          </div>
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
