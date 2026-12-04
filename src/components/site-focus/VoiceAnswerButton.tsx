"use client";

/**
 * Кнопка «Отвечать голосом · вопрос 3» — вход в звонок с текущего места.
 *
 * Кнопка не открывает звонок сама: она ведёт на /tools с фокусом в URL и
 * заранее кладёт список вопросов в sessionStorage, чтобы экзаменатор начал
 * с текущего вопроса. Без фокуса кнопки нет: отвечать не по чему.
 */
import Link from "next/link";
import { Mic } from "lucide-react";

import {
  siteFocusHref,
  storeSiteFocusQuestions,
  useSiteFocusContext,
  type SiteFocus,
  type SiteFocusQuestion,
} from "./SiteFocus";

const KIND_LABEL: Record<"colloquium" | "test", string> = {
  colloquium: "коллоквиум",
  test: "тест",
};

/** Полное имя для скринридера: «Отвечать голосом: коллоквиум, вопрос 3 из 21». */
export function voiceAnswerLabel(focus: SiteFocus): string {
  const number = (focus.questionIndex ?? 0) + 1;
  const kind = focus.kind ? KIND_LABEL[focus.kind] : "раздел";
  const total = focus.total !== undefined ? ` из ${focus.total}` : "";
  return `Отвечать голосом: ${kind}, вопрос ${number}${total}`;
}

export function VoiceAnswerButton({
  focus,
  questions,
  className,
}: {
  focus: SiteFocus | null;
  /** Список вопросов, уже загруженный страницей: тестовый банк из URL не вернуть. */
  questions?: readonly SiteFocusQuestion[];
  className?: string;
}) {
  const { setFocus, callRequested } = useSiteFocusContext();
  if (!focus) return null;

  const number = (focus.questionIndex ?? 0) + 1;

  function publish() {
    if (questions?.length) storeSiteFocusQuestions(focus as SiteFocus, questions);
    // Провайдер есть только на /tools; на странице коллоквиума это no-op,
    // и место всё равно уезжает в ссылку и sessionStorage.
    setFocus(focus, questions ? [...questions] : undefined);
  }

  return (
    <Link
      href={siteFocusHref(focus)}
      onClick={publish}
      aria-label={voiceAnswerLabel(focus)}
      aria-current={callRequested ? "true" : undefined}
      className={
        "inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-bold text-white transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] " +
        (className ?? "")
      }
    >
      <Mic className="h-4 w-4" aria-hidden />
      Отвечать голосом · вопрос {number}
    </Link>
  );
}
