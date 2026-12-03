"use client";

/**
 * B-239: скролл к якорю после клиентского рендера.
 *
 * `/academic` и `/curriculum` редиректят на `/study#plan`, а секции раздела
 * появляются только после готовности сессии. Браузер отрабатывает hash до
 * гидратации и один раз не находит цель — страница остаётся наверху, и кажется,
 * что «якорь ведёт не туда». Компонент досматривает hash после монтирования,
 * ждёт появления секции (до 2,5 с) и повторяет скролл на hashchange/клик.
 * Отступ 88px повторяет `scroll-mt-24`, чтобы заголовок не прятался под шапкой.
 */
import { useEffect } from "react";

const HEADER_OFFSET = 88;
const MAX_ATTEMPTS = 25;
const RETRY_MS = 100;

/** Скроллит документ к секции по id. Возвращает false, если секции ещё нет. */
export function scrollToSectionId(id: string, doc: Document = document): boolean {
  if (!id) return false;
  const target = doc.getElementById(id);
  if (!target) return false;
  const view = doc.defaultView;
  const top = target.getBoundingClientRect().top + (view?.scrollY ?? 0) - HEADER_OFFSET;
  // В globals.css у html стоит `scroll-behavior: smooth`, поэтому behavior
  // «auto» уходит в плавный скролл, который в headless/QA не доезжает и якорь
  // выглядит сломанным. «instant» игнорирует CSS и доводит переход сразу.
  if (view?.scrollTo) view.scrollTo({ top: Math.max(0, top), behavior: "instant" });
  else target.scrollIntoView({ block: "start" });
  return true;
}

export function HashScroll({ ready = true }: { ready?: boolean }) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;

    const tryScroll = () => {
      const hash = window.location.hash;
      if (!hash || hash.length < 2) return;
      if (scrollToSectionId(decodeURIComponent(hash.slice(1)))) return;
      if (attempts < MAX_ATTEMPTS) {
        attempts += 1;
        timer = setTimeout(tryScroll, RETRY_MS);
      }
    };

    tryScroll();

    const onHashChange = () => {
      attempts = 0;
      tryScroll();
    };
    // Клик по чипу в шапке: hash может не измениться, поэтому скроллим сами.
    const onClick = (event: MouseEvent) => {
      const element = event.target as HTMLElement | null;
      const anchor = element?.closest?.('a[href^="#"]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute("href") || "";
      if (href.length < 2) return;
      const id = decodeURIComponent(href.slice(1));
      if (!document.getElementById(id)) return;
      event.preventDefault();
      attempts = 0;
      if (window.location.hash !== href) {
        window.history.replaceState(null, "", href);
      }
      scrollToSectionId(id);
    };

    window.addEventListener("hashchange", onHashChange);
    document.addEventListener("click", onClick);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("hashchange", onHashChange);
      document.removeEventListener("click", onClick);
    };
  }, [ready]);

  return null;
}
