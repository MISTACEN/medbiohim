"use client";

/**
 * Кнопка «Наверх» для длинных списков (банк вопросов, хаб тестов).
 *
 * Почему не по `scroll`-событию: в оболочке прокручивается не окно, и даже
 * `document.scrollingElement.scrollTop` при мобильной эмуляции остаётся 0 —
 * обработчик мог не сработать вовсе (проверено на проде). Наблюдаем за
 * собственным якорем через IntersectionObserver: как только якорь ушёл из
 * вьюпорта, значит список прокручен и кнопка нужна.
 *
 * Якорь ставится в начало списка; сама кнопка — `fixed` НАД нижним меню
 * (иначе тап уходит в навигацию, B-124/B-227).
 */
import { useEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";
import { bottomNavClearance } from "@/lib/bottomNav";

export function ScrollTopButton() {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => setVisible(!entries[0]?.isIntersecting),
      { rootMargin: "-80px 0px 0px 0px", threshold: 0 },
    );
    observer.observe(anchor);
    return () => observer.disconnect();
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
