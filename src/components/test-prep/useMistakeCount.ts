"use client";

/**
 * Сколько вопросов банка ждёт повтора (У-818).
 *
 * Живёт отдельно от контроллера подготовки: экрану запуска нужен один счётчик,
 * а `usePreparation` уже на границе бюджета. Источник тот же, что у фильтра в
 * банке (`bank-progress.wrong` — последний вердикт на вопрос), поэтому числа на
 * двух экранах совпадают.
 */
import { useEffect, useState } from "react";
import { getBankProgress } from "@/lib/api";

export function useMistakeCount(testId: string, groupId?: string | null, enabled = true): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    // B-236: до готовности сессии запрос ушёл бы гостем и вернул 401 — счётчик
    // молча остался бы нулём, и чип не появился бы у вошедшего студента.
    if (!enabled) return () => { alive = false; };
    void getBankProgress(String(testId), groupId ?? undefined)
      .then((result) => {
        if (!alive || !result.ok) return;
        setCount(Math.max(0, Number((result.data as { wrong?: number })?.wrong ?? 0)));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [testId, groupId, enabled]);
  return count;
}
