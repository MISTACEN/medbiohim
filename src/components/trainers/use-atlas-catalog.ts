"use client";

/**
 * Каталог атласа: загрузка карточек, когда родитель их не передал.
 *
 * Вынесено из `HistologyAtlas`, чтобы компонент оставался в бюджете строк:
 * состояние загрузки и эффект — здесь, разметка и фильтры — там.
 */
import { useEffect, useState } from "react";
import { describeApiError } from "@/lib/errors";
import { listTrainerCatalog } from "@/lib/content-api";

export function useAtlasCatalog<T>(cards: T[] | undefined) {
  const [fetched, setFetched] = useState<T[]>([]);
  const [fetching, setFetching] = useState(cards === undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cards !== undefined) return;
    let alive = true;
    setFetching(true);
    listTrainerCatalog("histology", "mbh", 500)
      .then((result) => {
        if (!alive) return;
        if (result.ok) setFetched((result.data.items || []) as T[]);
        else setError(describeApiError(result.error) || "Не удалось загрузить атлас.");
      })
      .catch(() => {
        if (alive) setError("Не удалось загрузить атлас.");
      })
      .finally(() => {
        if (alive) setFetching(false);
      });
    return () => {
      alive = false;
    };
  }, [cards]);

  return { fetched, fetching, error, setError };
}
