"use client";

/**
 * Кнопка «Наверх» для длинных списков (банк вопросов, хаб тестов).
 *
 * Показываем её не по событию прокрутки, а по размеру страницы: если контент
 * выше трёх экранов, кнопка нужна сразу. Так поведение детерминировано —
 * в мобильной эмуляции и в тестах ни `scroll`-события, ни IntersectionObserver
 * не доставляются, а размер страницы измерим всегда.
 *
 * Кнопка `fixed` и стоит НАД нижним меню (иначе тап уходит в навигацию —
 * история B-124/B-227). Возврат — `scrollIntoView` по якорю, который лежит
 * в начале списка: прокручивается ровно тот контейнер, который скроллится.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUp } from "lucide-react";
import { bottomNavClearance } from "@/lib/bottomNav";

/** Страница считается длинной, если контента больше трёх экранов. */
const LONG_PAGE_SCREENS = 3;

export function ScrollTopButton({ always = false }: { always?: boolean }) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(always);

  useEffect(() => {
    if (always) return;
    const measure = () => {
      const height = Math.max(
        document.documentElement.scrollHeight,
        document.body.scrollHeight,
      );
      setVisible(height > window.innerHeight * LONG_PAGE_SCREENS);
    };
    measure();
    window.addEventListener("resize", measure);
    // Списки приходят запросом через несколько секунд после первого рендера.
    // Ни `ResizeObserver`, ни IntersectionObserver в мобильной эмуляции не
    // доставляют колбэки, поэтому перемеряем по таймеру: дешёво (одна очитка
    // раз в секунду) и работает везде. Когда кнопка показалась — опрос
    // прекращается.
    const timer = window.setInterval(() => {
      measure();
      const height = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
      if (height > window.innerHeight * LONG_PAGE_SCREENS) window.clearInterval(timer);
    }, 1000);
    return () => {
      window.removeEventListener("resize", measure);
      window.clearInterval(timer);
    };
  }, [always]);

  return (
    <>
      <div ref={anchorRef} aria-hidden className="h-px w-full" data-testid="scroll-top-anchor" />
      {visible && typeof document !== "undefined" && createPortal(
        <button
          type="button"
          aria-label="Наверх"
          data-testid="scroll-top"
          onClick={() => {
            const anchor = anchorRef.current;
            if (!anchor) return;
            const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            const behavior: ScrollBehavior = reduce ? "auto" : "smooth";
            // Возврат — в самое начало страницы, а не к началу списка: фильтры
            // и заголовок стоят выше. Если окно не прокручивается (оболочка
            // скроллит внутренний контейнер), падаем на якорь.
            window.scrollTo({ top: 0, behavior });
            window.setTimeout(() => {
              if (window.scrollY > 8) anchor.scrollIntoView({ behavior: "auto", block: "start" });
            }, 450);
          }}
          className="fixed right-3 z-30 grid h-11 w-11 place-items-center rounded-full border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-lg active:scale-95"
          style={{ bottom: `calc(${bottomNavClearance(0)}px + 12px)` }}
        >
          <ArrowUp className="h-5 w-5" aria-hidden />
        </button>,
        document.body,
      )}
    </>
  );
}
