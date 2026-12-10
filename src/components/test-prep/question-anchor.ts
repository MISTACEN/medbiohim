"use client";

import { useEffect } from "react";

/**
 * Возврат к началу вопроса при переходе между вопросами.
 *
 * Замер на проде (390×844, банк «Оргхимия: 1.1», 3-й вопрос): после тапа
 * «Следующий» страница оставалась на scrollY 392, и строка «Вопрос 3 из 10»
 * нового вопроса оказывалась на 32–72 px — ровно под липкой шапкой
 * прохождения (8–68 px). Студент видел середину карточки без номера вопроса.
 *
 * Скроллим только когда начало вопроса реально перекрыто: если карточка уже
 * ниже шапки, ничего не двигаем — иначе каждый переход дёргал бы страницу на
 * пустом месте и прятал карту вопросов.
 */

/** Высота липкой шапки прохождения (8 px отступ + 60 px шапка) + 8 px просвета. */
export const QUESTION_ANCHOR_OFFSET = 76;

/**
 * Куда прокрутить, чтобы начало вопроса встало под шапкой.
 * `null` — прокрутка не нужна (начало вопроса уже видно).
 */
export function questionScrollTarget(
  cardTop: number,
  scrollY: number,
  offset: number = QUESTION_ANCHOR_OFFSET,
): number | null {
  if (!Number.isFinite(cardTop) || !Number.isFinite(scrollY) || !Number.isFinite(offset)) return null;
  if (cardTop >= offset) return null;
  const target = Math.round(scrollY - (offset - cardTop));
  return target > 0 ? target : 0;
}

/** Прокрутить страницу к началу текущего вопроса, если он ушёл под шапку. */
export function scrollToQuestionAnchor(
  selector: string = "[data-question-anchor]",
  win: Window = window,
): void {
  if (typeof win === "undefined" || typeof win.document === "undefined") return;
  const card = win.document.querySelector(selector);
  if (!card) return;
  const rect = card.getBoundingClientRect();
  // Нулевая высота — вёрстки нет (jsdom, скрытая вкладка): двигать нечего.
  if (rect.height === 0) return;
  const target = questionScrollTarget(rect.top, win.scrollY);
  if (target == null) return;
  win.scrollTo({ top: target, behavior: "instant" as ScrollBehavior });
}

/**
 * Эффект «новый вопрос — его начало на экране». Зависимость — id вопроса:
 * при смене вопроса (и при первом рендере, если страница открылась со
 * сохранённой позиции) начало карточки возвращается под шапку.
 */
export function useQuestionAnchor(
  questionId: string | number | undefined | null,
  selector: string = "[data-question-anchor]",
): void {
  useEffect(() => {
    if (typeof window === "undefined") return;
    // Без requestAnimationFrame: на замере в браузере rAF не срабатывал вовсе
    // (страница с замороженным кадром), и вопрос оставался под шапкой.
    // К моменту useEffect DOM уже разложен, getBoundingClientRect точен.
    scrollToQuestionAnchor(selector);
  }, [questionId, selector]);
}