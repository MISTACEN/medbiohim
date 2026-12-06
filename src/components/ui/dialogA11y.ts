"use client";

/**
 * Клавиатурная обвязка модальных окон (B-222).
 *
 * До этого хука `Modal` умел только закрываться по Escape, но не управлял
 * фокусом: после открытия `document.activeElement` оставался `BODY`, Tab уходил
 * в страницу под затемнением, а после закрытия фокус не возвращался на кнопку,
 * которая окно открыла. Скринридер и клавиатура теряли контекст.
 *
 * Здесь собрано всё, что должно быть у любого `role="dialog"`:
 *  - начальный фокус внутрь окна (`[data-dialog-autofocus]`, явный ref, первый
 *    интерактивный элемент или сама карточка с `tabIndex={-1}`);
 *  - Tab/Shift+Tab заперты внутри окна;
 *  - Escape закрывает только верхнее окно (стек), поэтому вложенная модалка не
 *    закрывает вместе с собой родительскую;
 *  - после закрытия фокус возвращается туда, откуда окно открыли;
 *  - прокрутка страницы под окном заблокирована (со счётчиком для вложенных
 *    окон и без скачка из-за исчезнувшего скроллбара).
 */

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "audio[controls]",
  "video[controls]",
  "summary",
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(",");

/** Видимые и реально достижимые Tab-ом элементы внутри окна, в порядке DOM. */
export function focusableWithin(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((element) => {
    if (element.tabIndex < 0) return false;
    if (element.closest('[hidden], [aria-hidden="true"]')) return false;
    return true;
  });
}

/**
 * Пока окно открыто, всё вне его ветки в DOM помечается `inert`.
 * `aria-modal` скрывает фон только от скринридера, а браузерные Tab/клики
 * и переход по ссылкам страницы под затемнением оставались доступны.
 * Поднимаемся от окна к `body` и у каждого предка помечаем соседей — так
 * изоляция работает и для модалки, отрисованной глубоко в дереве.
 */
type BackgroundUndo = () => void;

function isolateBackground(dialog: HTMLElement): BackgroundUndo {
  const marked: Array<{ element: Element; hadInert: boolean }> = [];
  let node: Element = dialog;
  const root = document.documentElement;
  while (node.parentElement && node.parentElement !== root) {
    const parent = node.parentElement;
    for (const sibling of Array.from(parent.children)) {
      if (sibling === node) continue;
      if (sibling.tagName === "SCRIPT" || sibling.tagName === "STYLE") continue;
      marked.push({ element: sibling, hadInert: sibling.hasAttribute("inert") });
      sibling.setAttribute("inert", "");
    }
    if (parent === document.body) break;
    node = parent;
  }
  return () => {
    for (const { element, hadInert } of marked) {
      if (!hadInert) element.removeAttribute("inert");
    }
  };
}

/** Открытые окна: Escape и Tab обрабатывает только верхнее. */
const dialogStack: HTMLElement[] = [];

let scrollLockCount = 0;
let bodyStyleBeforeLock: { overflow: string; paddingRight: string } | null = null;

function lockBodyScroll(): void {
  if (typeof document === "undefined") return;
  if (scrollLockCount === 0) {
    const body = document.body;
    bodyStyleBeforeLock = { overflow: body.style.overflow, paddingRight: body.style.paddingRight };
    // Компенсация исчезающего скроллбара: иначе страница дёргается вбок.
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      const current = Number.parseFloat(window.getComputedStyle(body).paddingRight) || 0;
      body.style.paddingRight = `${current + scrollbarWidth}px`;
    }
  }
  scrollLockCount += 1;
}

function unlockBodyScroll(): void {
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount > 0 || !bodyStyleBeforeLock || typeof document === "undefined") return;
  document.body.style.overflow = bodyStyleBeforeLock.overflow;
  document.body.style.paddingRight = bodyStyleBeforeLock.paddingRight;
  bodyStyleBeforeLock = null;
}

type DialogA11yOptions = {
  /** Окно в разметке: пока false, слушатели и блокировка скролла не включаются. */
  open: boolean;
  /** Закрытие по Escape; undefined — Escape игнорируется (`closeOnEscape={false}`). */
  onEscape?: () => void;
  /** Куда ставить начальный фокус, если внутри нет `[data-dialog-autofocus]`. */
  initialFocus?: RefObject<HTMLElement | null>;
};

export function useDialogA11y<T extends HTMLElement>({ open, onEscape, initialFocus }: DialogA11yOptions) {
  const dialogRef = useRef<T | null>(null);
  const onEscapeRef = useRef(onEscape);

  // Колбэк обычно inline (`onClose={() => setOpen(false)}`), поэтому держим его
  // в ref: иначе эффект пересоздавался бы на каждый рендер и терял сохранённый фокус.
  useEffect(() => {
    onEscapeRef.current = onEscape;
  }, [onEscape]);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const restoreTo =
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : null;

    dialogStack.push(dialog);
    lockBodyScroll();
    const restoreBackground = isolateBackground(dialog);

    const autofocus = dialog.querySelector<HTMLElement>("[data-dialog-autofocus]");
    const target =
      autofocus ??
      initialFocus?.current ??
      focusableWithin(dialog)[0] ??
      dialog;
    target.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      // Событие из вложенного окна обрабатывает только верхнее.
      if (dialogStack[dialogStack.length - 1] !== dialog) return;

      if (event.key === "Escape") {
        if (!onEscapeRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        onEscapeRef.current();
        return;
      }

      if (event.key !== "Tab") return;

      const items = focusableWithin(dialog);
      if (items.length === 0) {
        event.preventDefault();
        dialog.focus({ preventScroll: true });
        return;
      }

      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (!active || !dialog.contains(active)) {
        event.preventDefault();
        first.focus({ preventScroll: true });
        return;
      }
      if (event.shiftKey) {
        if (active === first || active === dialog) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        }
        return;
      }
      if (active === last) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };

    // capture: обработчики страницы под окном не должны перехватить Tab/Escape.
    document.addEventListener("keydown", onKeyDown, true);

    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      const index = dialogStack.indexOf(dialog);
      if (index >= 0) dialogStack.splice(index, 1);
      // Сначала снимаем inert: иначе вернуть фокус на кнопку-триггер нельзя.
      restoreBackground();
      unlockBodyScroll();
      if (restoreTo && restoreTo.isConnected) restoreTo.focus({ preventScroll: true });
    };
  }, [open, initialFocus]);

  return dialogRef;
}
