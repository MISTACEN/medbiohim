"use client";

/** Таймер «Режима экзамена»: обратный отсчёт от выбранного лимита.
 *
 *  Отсчёт идёт по wall-clock (дедлайн), а не по числу тиков: в фоновой
 *  вкладке браузер душит `setInterval`, и таймер на декременте «ушёл бы в
 *  плюс». Паузы при уходе с вкладки нет — так и задумано.
 *
 *  Кука не нужна: попытка живёт в одном компоненте, состояние — в React.
 */

import { useCallback, useEffect, useRef, useState } from "react";

/** Доступные лимиты экзамена, минут. */
export const EXAM_LIMIT_MINUTES = [15, 30, 60] as const;

/** За сколько секунд до нуля показать предупреждение. */
export const EXAM_WARNING_SECONDS = 5 * 60;

export type ExamTimerStatus = "idle" | "running" | "expired";

export type ExamTimer = {
  status: ExamTimerStatus;
  remainingSec: number;
  /** Осталось не больше 5 минут (только во время отсчёта). */
  warning: boolean;
  expired: boolean;
  start: () => void;
  reset: () => void;
};

/** `mm:ss`; на 60 минутах — «60:00», часы не нужны. */
export function formatExamClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function useExamTimer(limitMinutes: number, onExpire: () => void): ExamTimer {
  const [status, setStatus] = useState<ExamTimerStatus>("idle");
  const [remainingSec, setRemainingSec] = useState(limitMinutes * 60);
  const deadlineRef = useRef(0);
  const expiredRef = useRef(false);
  const onExpireRef = useRef(onExpire);

  // Свежий колбэк без пересоздания интервала.
  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  // Пока экзамен не начат, смена лимита сразу меняет видимый отсчёт.
  useEffect(() => {
    if (status === "idle") setRemainingSec(limitMinutes * 60);
  }, [limitMinutes, status]);

  useEffect(() => {
    if (status !== "running") return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0 && !expiredRef.current) {
        expiredRef.current = true;
        setStatus("expired");
        onExpireRef.current();
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  const start = useCallback(() => {
    expiredRef.current = false;
    deadlineRef.current = Date.now() + limitMinutes * 60_000;
    setRemainingSec(limitMinutes * 60);
    setStatus("running");
  }, [limitMinutes]);

  const reset = useCallback(() => {
    expiredRef.current = false;
    setStatus("idle");
    setRemainingSec(limitMinutes * 60);
  }, [limitMinutes]);

  return {
    status,
    remainingSec,
    warning: status === "running" && remainingSec <= EXAM_WARNING_SECONDS,
    expired: status === "expired",
    start,
    reset,
  };
}
