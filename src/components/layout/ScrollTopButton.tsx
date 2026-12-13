"use client";

/**
 * Кнопка «Наверх» для длинных списков (банк вопросов, хаб тестов, каталог).
 *
 * На телефоне список на 200–900 карточек: долистать до фильтров обратно
 * пальцем — это десятки свайпов. Кнопка появляется после 600 px, стоит НАД
 * нижним меню (иначе тап уходит в навигацию — история B-124/B-227) и
 * прокручивает плавно, но с уважением к `prefers-reduced-motion`.
 */
import { useCallback, useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { bottomNavClearance } from "@/lib/bottomNav";

/** В приложении прокручивается не окно, а внутренний контейнер (`main`). */
function findScroller(target: EventTarget | null): HTMLElement | null {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== document.body) {
    if (node.scrollHeight - node.clientHeight > 200) return node;
    node = node.parentElement;
  }
  const main = document.querySelector("main");
  if (main instanceof HTMLElement && main.scrollHeight - main.clientHeight > 200) return main;
  return document.scrollingElement instanceof HTMLElement ? document.scrollingElement : null;
}

export function ScrollTopButton({ threshold = 600 }: { threshold?: number }) {
  const [visible, setVisible] = useState(false);

  const read = useCallback((event?: Event) => {
    const scroller = findScroller(event?.target ?? null);
    setVisible(Boolean(scroller && scroller.scrollTop > threshold));
  }, [threshold]);

  useEffect(() => {
    read();
    const onScroll = (event: Event) => read(event);
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true } as EventListenerOptions);
  }, [read]);

  if (!visible) return null;

  return (
    <button
      type="button"
      aria-label="Наверх"
      data-testid="scroll-top"
      onClick={() => {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const behavior: ScrollBehavior = reduce ? "auto" : "smooth";
        const scroller = findScroller(document.querySelector("main"));
        if (scroller) scroller.scrollTo({ top: 0, behavior });
        window.scrollTo({ top: 0, behavior });
      }}
      className="fixed right-3 z-30 grid h-11 w-11 place-items-center rounded-full border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-lg active:scale-95"
      style={{ bottom: `calc(${bottomNavClearance(0)}px + 12px)` }}
    >
      <ArrowUp className="h-5 w-5" aria-hidden />
    </button>
  );
}
