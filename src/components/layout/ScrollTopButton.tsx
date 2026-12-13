"use client";

/**
 * Кнопка «Наверх» для длинных списков (банк вопросов, хаб тестов, каталог).
 *
 * На телефоне список на 200–900 карточек: долистать до фильтров обратно
 * пальцем — это десятки свайпов. Кнопка появляется после 600 px, стоит НАД
 * нижним меню (иначе тап уходит в навигацию — история B-124/B-227) и
 * прокручивает плавно, но с уважением к `prefers-reduced-motion`.
 */
import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { bottomNavClearance } from "@/lib/bottomNav";

export function ScrollTopButton({ threshold = 600 }: { threshold?: number }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > threshold);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [threshold]);

  if (!visible) return null;

  return (
    <button
      type="button"
      aria-label="Наверх"
      data-testid="scroll-top"
      onClick={() => {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
      }}
      className="fixed right-3 z-30 grid h-11 w-11 place-items-center rounded-full border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-lg active:scale-95"
      style={{ bottom: `calc(${bottomNavClearance(0)}px + 12px)` }}
    >
      <ArrowUp className="h-5 w-5" aria-hidden />
    </button>
  );
}
