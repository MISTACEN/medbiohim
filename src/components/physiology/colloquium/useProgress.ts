"use client";

import { useCallback, useEffect, useState } from "react";
import { entryKey, readProgress, writeProgress, type ProgressMap } from "./storage";
import type { Verdict } from "./types";

/**
 * Прогресс отработки: pass/partial/fail по единице (`question:id` / `task:id`),
 * попытки копятся и переживают перезагрузку. В SSR карта пустая до монтирования.
 */
export function useProgress() {
  const [map, setMap] = useState<ProgressMap>({});

  useEffect(() => {
    setMap(readProgress());
  }, []);

  const record = useCallback((kind: "question" | "task", id: number, verdict: Verdict) => {
    setMap((previous) => {
      const key = entryKey(kind, id);
      const next: ProgressMap = {
        ...previous,
        [key]: { verdict, attempts: (previous[key]?.attempts ?? 0) + 1, at: Date.now() },
      };
      writeProgress(next);
      return next;
    });
  }, []);

  return { map, record };
}
