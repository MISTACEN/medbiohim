"use client";

/**
 * У-222/У-225: секция ниже сгиба монтируется, когда до неё дошёл скролл.
 *
 * `next/dynamic` один ещё не экономит: React рендерит компонент сразу, и чанк
 * грузится вместе с первым экраном. Здесь до момента видимости остаётся только
 * заглушка высотой `minHeight` (чтобы якорь и scroll-позиция не прыгали), а
 * тяжёлый раздел подключается при подходе к нему с запасом `rootMargin`.
 *
 * Исключения:
 *  - браузер без IntersectionObserver (старый Safari, тесты) — рендерим сразу;
 *  - переход по ссылке-якорю (`#assignments`) — секция нужна немедленно,
 *    иначе скролл приедет в пустое место.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";

export function LazyBelowFold({
  id,
  label,
  children,
  minHeight = 320,
  rootMargin = "800px",
  className = "scroll-mt-24",
}: {
  id?: string;
  /** Для скринридера и placeholder: «Отработки», «Учебный план». */
  label: string;
  children: ReactNode;
  minHeight?: number;
  rootMargin?: string;
  className?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (shown) return;
    const target = id ? `#${id}` : "";
    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    if (target && window.location.hash === target) {
      setShown(true);
      return;
    }
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );
    observer.observe(node);

    // Клик по чипу меняет hash без перезагрузки — реагируем и на это.
    const onHash = () => {
      if (target && window.location.hash === target) setShown(true);
    };
    window.addEventListener("hashchange", onHash);
    return () => {
      observer.disconnect();
      window.removeEventListener("hashchange", onHash);
    };
  }, [id, rootMargin, shown]);

  return (
    <section ref={ref} id={id} className={className} aria-label={label} aria-busy={!shown}>
      {shown ? (
        children
      ) : (
        <div
          className="flex items-center justify-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--card)] text-sm text-[var(--muted)]"
          style={{ minHeight }}
        >
          {label} — загрузится при прокрутке
        </div>
      )}
    </section>
  );
}
