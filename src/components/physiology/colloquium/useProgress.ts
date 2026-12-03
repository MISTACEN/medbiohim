"use client";

import { useCallback, useEffect, useState } from "react";
import { readProgress, writeProgress, type ProgressMap } from "./storage";
import type { Verdict } from "./types";

/**
 * Прогресс отработки: pass/partial/fail по id вопроса, попытки копятся и
 * переживают перезагрузку (localStorage). В SSR карта пустая до монтирования.
 */
export function useProgress() {
  const [map, setMap] = useState<ProgressMap>({});

  useEffect(() => {
    setMap(readProgress());
  }, []);

  const record = useCallback((id: number, verdict: Verdict) => {
    setMap((previous) => {
      const next: ProgressMap = {
        ...previous,
        [id]: { verdict, attempts: (previous[id]?.attempts ?? 0) + 1, at: Date.now() },
      };
      writeProgress(next);
      return next;
    });
  }, []);

  return { map, record };
}
