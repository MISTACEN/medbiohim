"use client";

import { useEffect, useState } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

/**
 * Системная настройка «меньше движения». CSS-анимации гасит глобальный
 * `@media (prefers-reduced-motion)`, но SMIL (`<animate>` внутри SVG) от CSS
 * не зависит — его приходится отключать в разметке, поэтому нужен JS-флаг.
 *
 * До гидратации возвращаем false: сервер не знает настройку, а мигать
 * «показать анимацию → убрать» дешевле, чем потерять стрелки на первом кадре.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(QUERY);
    setReduced(query.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener?.("change", onChange);
    return () => query.removeEventListener?.("change", onChange);
  }, []);

  return reduced;
}
