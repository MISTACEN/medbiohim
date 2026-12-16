"use client";

import type { ReactNode } from "react";
import { Info } from "lucide-react";

/**
 * B-224 / У-203: подпись с иконкой «клик по фону окно не закрывает».
 *
 * `TestQuestionModal` намеренно не закрывается кликом по фону (чтобы
 * случайный тап не стёр правки), но об этом нигде не говорилось — окно
 * выглядело «залипшим». Подпись с иконкой объясняет правило рядом с
 * заголовком; фокус, Tab-ловушка и возврат фокуса — в `Modal`/`useDialogA11y`.
 *
 * Текст по умолчанию — для редактора вопроса; другой экран может передать
 * свой через `children`.
 */
export function BackdropLockNote({
  children,
  className = "",
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <p role="note" className={`flex items-start gap-1.5 text-xs text-[var(--muted)] ${className}`}>
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        {children ??
          "Клик по фону окно не закрывает — изменения сохраняет только «Сохранить». Закрыть без сохранения можно крестиком или клавишей Esc."}
      </span>
    </p>
  );
}
