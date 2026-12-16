"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { ActionFeedback, useActionFeedback, type ActionFeedbackStatus } from "./ActionFeedback";
import { useConfirm, type ConfirmOptions, type ConfirmUndoOptions } from "./ConfirmDialog";

/**
 * У-200: единый сценарий действия — «нажал → (подтверждение) → спиннер →
 * результат → что дальше».
 *
 * Собирает в одной точке то, что уже есть в общем слое: `useConfirm`
 * (У-201: диалог для необратимого, undo-тост на 10 секунд для обратимого) и
 * `useActionFeedback` (спиннер → успех/ошибка → следующее действие). Экран
 * больше не собирает эту цепочку заново и не может забыть подтверждение,
 * отмену или сообщение о результате.
 *
 *   const flow = useActionFlow();
 *   await flow.run({
 *     confirm: { title: "Удалить лекцию «Нервная система»?", destructive: true },
 *     loading: "Удаляю…",
 *     success: "Лекция удалена",
 *     error: "Не удалось удалить",
 *     nextLabel: "Повторить",
 *     task: () => deleteLecture(id),
 *   });
 *   return <>{flow.feedback}{flow.dialog}{flow.toast}</>;
 *
 * Обратимое действие выполняется сразу: `undo` показывает тост с отменой
 * (по умолчанию 10 с). Для чужой записи (У-202) передайте `confirm` из
 * `foreignEditPrompt(...)` и `undo`.
 */

export type ActionFlowSpec<T = unknown> = {
  /** Работа действия; вызывается только после подтверждения, если оно задано. */
  task: () => Promise<T>;
  /** Необратимое изменение: сначала диалог подтверждения (У-201). */
  confirm?: ConfirmOptions;
  /** Обратимое изменение: после успеха — undo-тост (У-201). */
  undo?: Omit<ConfirmUndoOptions, "message"> & { message?: ReactNode };
  /** Текст во время работы. */
  loading?: ReactNode;
  /** Текст после успеха. */
  success?: ReactNode;
  /** Текст ошибки. */
  error?: ReactNode;
  /** Подпись «что дальше» после успеха или ошибки. */
  nextLabel?: ReactNode;
};

export type ActionFlowResult<T> =
  | { ok: true; result: T; cancelled: false }
  | { ok: false; cancelled: boolean; error?: unknown };

export type ActionFlow = {
  status: ActionFeedbackStatus;
  message: ReactNode | null;
  run<T>(spec: ActionFlowSpec<T>): Promise<ActionFlowResult<T>>;
  reset(): void;
  /** Готовый `ActionFeedback` с текущим статусом и кнопкой «что дальше». */
  feedback: ReactNode;
  /** Диалог подтверждения — рендерить в разметке. */
  dialog: ReactNode;
  /** Undo-тост — рендерить в разметке. */
  toast: ReactNode;
};

export function useActionFlow(): ActionFlow {
  const { confirm, undo, dialog, toast } = useConfirm();
  const { status, run: runFeedback, reset: resetFeedback } = useActionFeedback();
  const [message, setMessage] = useState<ReactNode | null>(null);
  const lastSpec = useRef<ActionFlowSpec<unknown> | null>(null);

  const run = useCallback(
    async <T,>(spec: ActionFlowSpec<T>): Promise<ActionFlowResult<T>> => {
      lastSpec.current = spec as ActionFlowSpec<unknown>;

      if (spec.confirm) {
        const agreed = await confirm(spec.confirm);
        if (!agreed) return { ok: false, cancelled: true };
      }

      setMessage(spec.loading ?? "Выполняю…");
      try {
        const result = (await runFeedback(() => spec.task())) as T;
        setMessage(spec.success ?? "Готово");
        if (spec.undo) {
          const { message: undoMessage, seconds, ...rest } = spec.undo;
          undo({
            ...rest,
            message: undoMessage ?? spec.success ?? "Готово",
            seconds: seconds ?? 10,
          });
        }
        return { ok: true, result, cancelled: false };
      } catch (error) {
        setMessage(spec.error ?? "Не удалось. Попробуйте ещё раз.");
        return { ok: false, cancelled: false, error };
      }
    },
    [confirm, runFeedback, undo],
  );

  const clear = useCallback(() => {
    setMessage(null);
    resetFeedback();
  }, [resetFeedback]);

  // «Что дальше»: после ошибки кнопка повторяет тот же сценарий, после
  // успеха — просто закрывает сообщение.
  const next = useCallback(() => {
    const spec = lastSpec.current;
    if (status === "error" && spec) {
      void run(spec);
      return;
    }
    clear();
  }, [clear, run, status]);

  const nextLabel =
    status === "success" || status === "error" ? lastSpec.current?.nextLabel : undefined;

  const feedback = (
    <ActionFeedback status={status} message={message} nextLabel={nextLabel} onNext={next} />
  );

  return { status, message, run, reset: clear, feedback, dialog, toast };
}
