"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Отсчёт времени вопроса экзамена по дедлайну, а не декрементом.
 *
 * Два дефекта старого `setInterval(..., 1000)`:
 * - эффект зависел от `submit` → `selected`, поэтому каждый клик по варианту
 *   перезапускал интервал, и отсчёт фактически стоял (P-129);
 * - браузер душит таймеры скрытой вкладки, поэтому в фоне время замирало
 *   (P-138).
 *
 * Здесь хранится только момент окончания: остаток при каждом тике и на
 * `visibilitychange` считается от `Date.now()`, поэтому ни клики, ни фон на
 * него не влияют.
 */
export function useExamCountdown({ running, seconds }: { running: boolean; seconds: number }) {
  const [timeLeft, setTimeLeftState] = useState(seconds);
  const deadline = useRef(0);

  /** Новая порция времени: вызывается при старте вопроса и восстановлении. */
  const setTimeLeft = useCallback((value: number) => {
    const safe = Math.max(0, Math.round(Number(value) || 0));
    deadline.current = Date.now() + safe * 1000;
    setTimeLeftState(safe);
  }, []);

  useEffect(() => {
    if (!running || !seconds) return;
    const tick = () => {
      if (!deadline.current) return;
      setTimeLeftState(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 500);
    // В фоне тики могут не приходить — пересчитываем сразу при возврате.
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [running, seconds]);

  return { timeLeft, setTimeLeft };
}
