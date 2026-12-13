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
import { ArrowUp } from "lucide-react";
import { bottomNavClearance } from "@/lib/bottomNav";

/** Страница считается длинной, если контента больше трёх экранов. */
const LONG_PAGE_SCREENS = 3;

export function ScrollTopButton() {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const measure = () => {
      const height = Math.max(
        document.documentElement.scrollHeight,
        document.body.scrollHeight,
      );
      setVisible(height > window.innerHeight * LONG_PAGE_SCREENS);
    };
    measure();
    window.addEventListener("resize", measure);
    // Списки приходят запросом через несколько секунд после первого рендера:
    // без ResizeObserver кнопка не появлялась, потому что в момент монтирования
    // страница была короче трёх экранов.
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(document.body);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, []);

  return (
    <>
      <div ref={anchorRef} aria-hidden className="h-px w-full" data-testid="scroll-top-anchor" />
      {visible && (
        <button
          type="button"
          aria-label="Наверх"
          data-testid="scroll-top"
          onClick={() => {
            const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            anchorRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
          }}
          className="fixed right-3 z-30 grid h-11 w-11 place-items-center rounded-full border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-lg active:scale-95"
          style={{ bottom: `calc(${bottomNavClearance(0)}px + 12px)` }}
        >
          <ArrowUp className="h-5 w-5" aria-hidden />
        </button>
      )}
    </>
  );
}
