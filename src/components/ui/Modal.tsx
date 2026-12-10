"use client";

/**
 * Модальное окно общего слоя (этап D).
 *
 * Разметка «затемнение + карточка по центру» была скопирована в 9 местах
 * (`fixed inset-0 z-[…] grid place-items-center bg-black/40 p-4` + `card`),
 * причём Escape и клик по фону работали по-разному: где-то только кнопкой.
 * Здесь они собраны в одном месте.
 *
 * Компонент — оболочка, а не диалог: заголовок, тело и кнопки передаёт
 * вызывающий, поэтому `useConfirm` может рисовать свой `alertdialog`
 * с иконкой предупреждения, а редактор — обычную форму.
 *
 * Фокус, Tab-ловушка, возврат фокуса и блокировка прокрутки страницы лежат в
 * `useDialogA11y` (B-222): раньше окно открывалось с фокусом на `document.body`,
 * а Tab уходил в страницу под затемнением.
 *
 * B-226/У-206: в тёмных темах `bg-black/40` почти не отделяет карточку от
 * страницы (1.05:1 — оба цвета близки к чёрному), поэтому к затемнению добавлен
 * `backdrop-blur-sm`: размытие фона не зависит от прозрачности оверлея.
 * Затемнение — один токен `MODAL_BACKDROP`, одинаковый в светлой и тёмной теме
 * (см. ниже): раньше он дублировался в ветках `sheet`/обычной и мог разъехаться.
 *
 * Затемнение помечено `data-motion="none"`: `main > *` анимирует fade-up
 * (`transform`), а transform на прямом ребёнке `<main>` превращает
 * `position: fixed` в relative-to-document и растягивает backdrop на высоту
 * документа (B-223).
 */
import { type ReactNode } from "react";
import { useDialogA11y } from "./dialogA11y";

export type ModalRole = "dialog" | "alertdialog";
export type ModalLevel = 50 | 60 | 70;
export type ModalSize = "sm" | "md" | "lg" | "xl" | "2xl" | "5xl" | "none";

const LEVEL_CLASSES: Record<ModalLevel, string> = {
  50: "z-50",
  60: "z-[60]",
  70: "z-[70]",
};

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
  "2xl": "max-w-6xl",
  "5xl": "max-w-5xl",
  // Ширина приходит из className: нижние шторки задают свой max-w-*.
  none: "",
};

/**
 * У-206: затемнение — один токен для обеих тем (светлая и тёмная).
 * `backdrop-blur-sm` отделяет карточку в тёмной теме, где `bg-black/40` даёт
 * 1.05:1 (оба цвета близки к чёрному). Прозрачность и blur одинаковы в обеих
 * темах, поэтому контраст карточки к фону не «разъезжается» по темам.
 * Чтобы сделать затемнение темнее без blur — правится только здесь.
 */
const MODAL_BACKDROP = "bg-black/40 backdrop-blur-sm";

type Props = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  role?: ModalRole;
  /** id заголовка внутри окна: связывает `aria-labelledby` с реальным `<h2>`. */
  labelledBy?: string;
  describedBy?: string;
  /** Ещё одно имя, если заголовок не отдельным узлом. */
  label?: string;
  size?: ModalSize;
  level?: ModalLevel;
  /** Клик по затемнению закрывает так же, как Escape. */
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  /** `false` — карточка без стилей `.card` (полноэкранные читалки задают свои). */
  card?: boolean;
  /** Нижняя шторка: прижата к низу на телефоне, по центру с `sm`. */
  sheet?: boolean;
  className?: string;
};

export function Modal({
  open,
  onClose,
  children,
  role = "dialog",
  labelledBy,
  describedBy,
  label,
  size = "md",
  level = 60,
  closeOnBackdrop = true,
  closeOnEscape = true,
  card = true,
  sheet = false,
  className = "",
}: Props) {
  const dialogRef = useDialogA11y<HTMLDivElement>({
    open,
    onEscape: closeOnEscape ? onClose : undefined,
  });

  if (!open) return null;

  return (
    <div
      data-motion="none"
      className={
        (sheet
          ? `fixed inset-0 flex items-end justify-center ${MODAL_BACKDROP} p-0 sm:grid sm:place-items-center sm:p-4 `
          : `fixed inset-0 grid place-items-center ${MODAL_BACKDROP} p-4 `) + LEVEL_CLASSES[level]
      }
      onClick={closeOnBackdrop ? onClose : undefined}
    >
      <div
        ref={dialogRef}
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        aria-label={labelledBy ? undefined : label}
        tabIndex={-1}
        className={["w-full focus:outline-none", card ? "card" : "", SIZE_CLASSES[size], className]
          .filter(Boolean)
          .join(" ")}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
