"use client";

import { useEffect, useRef } from "react";

/**
 * Интервал, который молчит в скрытой вкладке.
 *
 * Обычный `setInterval` продолжает тикать, когда вкладка свёрнута или телефон
 * заблокирован: таймер будит процессор, колбэк дёргает сеть и React-рендеры —
 * это и есть основной расход батареи в PWA. Здесь интервал снимается на
 * `visibilitychange` и заводится снова при возврате, а пропущенный тик
 * догоняется одним немедленным вызовом (иначе счётчики «залипают» на времени
 * ухода со страницы).
 *
 * @param callback что делать на каждом тике (берётся из ref — можно передавать
 *   инлайн-стрелку, эффект не будет перезапускаться на каждый рендер);
 * @param delayMs период в миллисекундах; `null`/`0` — интервал выключен.
 */
export function useVisibleInterval(callback: () => void, delayMs: number | null) {
  const savedCallback = useRef(callback);

  useEffect(() => {
    savedCallback.current = callback;
  }, [callback]);

  useEffect(() => {
    if (delayMs == null || delayMs <= 0) return;
    if (typeof window === "undefined") return;

    let timer: number | null = null;
    const stop = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    const visible = () => document.visibilityState === "visible";
    const start = () => {
      stop();
      if (!visible()) return;
      timer = window.setInterval(() => {
        if (visible()) savedCallback.current();
      }, delayMs);
    };
    const onVisibilityChange = () => {
      const wasPaused = timer === null;
      start();
      if (wasPaused && visible()) savedCallback.current();
    };

    start();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [delayMs]);
}