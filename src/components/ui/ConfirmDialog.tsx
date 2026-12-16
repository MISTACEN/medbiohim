"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "./Button";
import { Modal } from "./Modal";

export type ConfirmOptions = {
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Опасное действие: красная кнопка и иконка предупреждения. */
  danger?: boolean;
  /**
   * У-201: то же, что `danger`, под новым именем. Старые вызовы с `danger`
   * не ломаются — стилизация берётся из `danger || destructive`.
   */
  destructive?: boolean;
};

/**
 * У-201: окно отмены для обратимых операций.
 *
 * Обратимое действие выполняется сразу (без блокирующего `confirm`), а тост
 * даёт окно в `seconds` (по умолчанию 10 с) на отмену. Клик «Отменить»
 * вызывает `onUndo` и закрывает тост; по истечении окна тост сам исчезает.
 */
export type ConfirmUndoOptions = {
  /** Текст тоста, напр. «Лекция удалена». */
  message: ReactNode;
  /** Что делать при клике «Отменить» (или обещание восстановления). */
  onUndo: () => void | Promise<unknown>;
  /** Окно отмены в секундах; по умолчанию 10. */
  seconds?: number;
  /** Подпись кнопки отмены; по умолчанию «Отменить». */
  undoLabel?: string;
};

type Pending = { options: ConfirmOptions; resolve: (value: boolean) => void };

/**
 * Один диалог подтверждения на всю админку.
 *
 * `window.confirm` блокирует поток, не стилизуется, на мобильных выглядит как
 * системная ошибка и не даёт показать, что именно удаляется. Здесь — promise-API:
 *
 *   const { confirm, dialog } = useConfirm();
 *   if (!(await confirm({ title: "Удалить объявление?", danger: true }))) return;
 *   ... и в разметке {dialog}
 *
 * Этап D: затемнение, карточка, Escape и клик по фону — это `Modal`, кнопки —
 * `Button`. Смысл остался прежним (`alertdialog` + фокус на подтверждении).
 *
 * У-201: необратимое — только после `confirm` (`destructive`); обратимое —
 * сразу, с undo-тостом через `undo({ message, onUndo })`. Оба узла ({dialog},
 * {toast}) возвращает хук; `const { confirm, dialog } = useConfirm()` не ломается.
 */
export function useConfirm() {
  const [pending, setPending] = useState<Pending | null>(null);
  const [toastOptions, setToastOptions] = useState<ConfirmUndoOptions | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => {
    setPending({ options, resolve });
  }), []);

  const close = useCallback((value: boolean) => {
    setPending((current) => {
      if (current) current.resolve(value);
      return null;
    });
  }, []);

  /** Показывает undo-тост: действие уже выполнено, остаётся только отмена. */
  const undo = useCallback((options: ConfirmUndoOptions) => {
    setToastOptions(options);
  }, []);

  const clearToast = useCallback(() => setToastOptions(null), []);

  // Фокус на подтверждении: Enter не должен случайно нажать «Отмена».
  // Ставит его `useDialogA11y` внутри `Modal` по маркеру `data-dialog-autofocus`;
  // setTimeout здесь больше не нужен (и не гоняется с начальным фокусом окна).

  // `destructive` (У-201) — alias для `danger`; старые вызовы не ломаются.
  const isDestructive = Boolean(pending?.options.danger || pending?.options.destructive);

  const dialog = pending ? (
    <Modal
      open
      onClose={() => close(false)}
      role="alertdialog"
      labelledBy="confirm-dialog-title"
      describedBy={pending.options.description ? "confirm-dialog-description" : undefined}
      className="space-y-4"
    >
      <div className="flex items-start gap-3">
        {isDestructive && <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-critical-fg)]" />}
        <div className="min-w-0">
          <h2 id="confirm-dialog-title" className="font-bold leading-snug">{pending.options.title}</h2>
          {pending.options.description && (
            <div id="confirm-dialog-description" className="mt-1 text-sm text-[var(--muted)]">{pending.options.description}</div>
          )}
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => close(false)}>
          {pending.options.cancelLabel || "Отмена"}
        </Button>
        <Button
          data-dialog-autofocus=""
          variant={isDestructive ? "danger" : "primary"}
          onClick={() => close(true)}
        >
          {pending.options.confirmLabel || "Подтвердить"}
        </Button>
      </div>
    </Modal>
  ) : null;

  const toast = toastOptions ? (
    <UndoToast options={toastOptions} onDone={clearToast} />
  ) : null;

  return { confirm, undo, dialog, toast };
}

/**
 * Undo-тост (У-201): сообщение + кнопка «Отменить» + таймер.
 * По истечении `seconds` (по умолчанию 10) сам исчезает; клик по «Отменить»
 * вызывает `onUndo` и закрывает тост раньше. `role="status"` — тост не рвёт
 * поток клавиатуры (фокус остаётся на триггере).
 */
function UndoToast({ options, onDone }: { options: ConfirmUndoOptions; onDone: () => void }) {
  const seconds = options.seconds ?? 10;

  useEffect(() => {
    const id = setTimeout(onDone, seconds * 1000);
    return () => clearTimeout(id);
  }, [onDone, seconds]);

  const handleUndo = () => {
    void Promise.resolve(options.onUndo());
    onDone();
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(84px+env(safe-area-inset-bottom))] left-1/2 z-[80] flex -translate-x-1/2 items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-lg md:bottom-4"
    >
      <span className="text-sm text-[var(--muted)]">{options.message}</span>
      <Button variant="secondary" size="sm" onClick={handleUndo}>
        {options.undoLabel || "Отменить"}
      </Button>
    </div>
  );
}
