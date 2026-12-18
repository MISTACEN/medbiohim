"use client";

/**
 * Правила клавиатуры раннера: где цифры и Enter означают действие, а где —
 * ввод текста.
 *
 * Держим их отдельной чистой функцией, а не внутри обработчика: ошибка здесь
 * стоит дорого — цифра вместо буквы в поле ответа или Enter, который уводит с
 * вопроса посреди печати. Проверяется без DOM-событий.
 */

/** Поля и редакторы, где клавиша принадлежит вводу, а не тесту. */
export function isTextEntryTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element.tagName !== "string") return false;
  const tag = element.tagName.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  if (element.isContentEditable === true) return true;
  // jsdom не выставляет `isContentEditable`, но атрибут в DOM есть.
  return typeof element.closest === "function"
    && element.closest('[contenteditable]:not([contenteditable="false"])') !== null;
}

/**
 * Элементы, у которых Enter уже есть действие: кнопка, ссылка, раскрывающийся
 * блок. Если фокус на них, второй обработчик дал бы двойной переход.
 */
export function isNativeActivationTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element.closest !== "function") return false;
  return element.closest(
    'button, a[href], summary, [role="button"], [role="link"], [role="menuitem"], [role="tab"]',
  ) !== null;
}

/** Открытый диалог перекрывает вопрос: его кнопки важнее горячих клавиш. */
export function isModalOpen(doc: Document | null = typeof document === "undefined" ? null : document): boolean {
  return Boolean(doc?.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]'));
}

/**
 * Номер варианта по клавише: 1–5 в верхнем ряду. Возвращает 1-based индекс или
 * 0, если клавиша — не выбор варианта.
 */
export function optionNumberFromKey(key: string): number {
  return /^[1-5]$/.test(key) ? Number(key) : 0;
}

/**
 * `R` в русской раскладке даёт «к» — подсказку нельзя терять из-за языка ввода.
 */
export function isExplanationKey(key: string): boolean {
  const lower = key.toLowerCase();
  return lower === "r" || lower === "к";
}

/**
 * `S` в русской раскладке даёт «ы» — пропуск вопроса не должен зависеть от
 * того, на каком языке набрана клавиша.
 */
export function isSkipKey(key: string): boolean {
  const lower = key.toLowerCase();
  return lower === "s" || lower === "ы";
}
