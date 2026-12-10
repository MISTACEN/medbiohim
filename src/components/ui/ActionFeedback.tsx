"use client";

import { useCallback, useState, type ReactNode } from "react";
import { AlertTriangle, Check, Loader2 } from "lucide-react";

/**
 * У-205: единая обратная связь после действия.
 *
 * Одна точка для «спиннер → успех/ошибка → что дальше», чтобы 9 системных
 * классов (У-201) и страницы не рисовали свои индикаторы по-разному.
 * Компонент — чистый вид по `status`; хук `useActionFeedback` гоняет
 * состояние от async-действия. Примитив слоя ui: не знает про конкретные
 * операции и API, принимает только состояние и текст.
 *
 * Как принимать в работу (У-200):
 *   const { status, run, reset } = useActionFeedback();
 *   <Button loading={status === "loading"} onClick={() => void run(() => save())}>
 *   <ActionFeedback
 *     status={status}
 *     message={status === "loading" ? "Сохраняю…" : status === "error" ? "Не удалось" : "Готово"}
 *     nextLabel={status === "error" ? "Повторить" : "Задать ещё"}
 *     onNext={reset}
 *   />
 */
export type ActionFeedbackStatus = "idle" | "loading" | "success" | "error";

export type ActionFeedbackProps = {
  status?: ActionFeedbackStatus;
  /** Текст состояния: «Сохраняю…», «Готово», «Не удалось». */
  message?: ReactNode;
  /** «Что дальше»: действие после результата (напр. «Задать ещё», «Повторить»). */
  nextLabel?: ReactNode;
  onNext?: () => void;
  /** `false` — не показывать «что дальше» даже при success/error. */
  showNext?: boolean;
  className?: string;
};

/** `error` кричит (assertive), остальные — шепчут (polite); idle молчит. */
const STATUS_ROLE: Record<ActionFeedbackStatus, string> = {
  idle: "status",
  loading: "status",
  success: "status",
  error: "alert",
};

export function ActionFeedback({
  status = "idle",
  message,
  nextLabel,
  onNext,
  showNext = true,
  className = "",
}: ActionFeedbackProps) {
  const showNextButton = showNext && (status === "success" || status === "error") && nextLabel != null;

  return (
    <div
      className={`flex items-center gap-2 text-sm ${className}`}
      role={STATUS_ROLE[status]}
      aria-live={status === "error" ? "assertive" : "polite"}
      aria-busy={status === "loading" || undefined}
    >
      {status === "loading" && <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />}
      {status === "success" && <Check className="h-4 w-4 shrink-0 text-[var(--status-ok-fg)]" aria-hidden="true" />}
      {status === "error" && <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--status-critical-fg)]" aria-hidden="true" />}
      {message != null && <span>{message}</span>}
      {showNextButton && (
        <button
          type="button"
          onClick={onNext}
          className="ml-auto rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs font-semibold"
        >
          {nextLabel}
        </button>
      )}
    </div>
  );
}

export type UseActionFeedback = {
  status: ActionFeedbackStatus;
  /** Текущий текст результата (задаётся вызывающим через `setMessage`). */
  message: ReactNode | null;
  /** Запускает задачу: loading → success (или error при reject). */
  run: (task: () => Promise<unknown>) => Promise<unknown>;
  /** Сброс в исходное состояние (idle + пустой текст). */
  reset: () => void;
  /** Подставляет/меняет текст результата (для success/error). */
  setMessage: (message: ReactNode | null) => void;
};

/**
 * Гоняет состояние от async-действия: `run` → loading → success/error.
 * Текст результата задаётся вызывающим через `setMessage`; само действие
 * (API, валидация) — в `task`, хук про него не знает.
 */
export function useActionFeedback(): UseActionFeedback {
  const [status, setStatus] = useState<ActionFeedbackStatus>("idle");
  const [message, setMessageState] = useState<ReactNode | null>(null);

  const run = useCallback(async (task: () => Promise<unknown>) => {
    setStatus("loading");
    try {
      const result = await task();
      setStatus("success");
      return result;
    } catch (error) {
      setStatus("error");
      throw error;
    }
  }, []);

  const reset = useCallback(() => {
    setStatus("idle");
    setMessageState(null);
  }, []);

  const setMessage = useCallback((next: ReactNode | null) => {
    setMessageState(next);
  }, []);

  return { status, message, run, reset, setMessage };
}
