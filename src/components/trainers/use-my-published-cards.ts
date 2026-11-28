"use client";

/**
 * Какие карточки атласа пришли из «Своих препаратов» текущего студента.
 *
 * Нужно, чтобы в атласе было видно свой снимок: раньше это знал только экран
 * «Свои препараты», а в общей сетке карточка ничем не отличалась.
 */
import { useEffect, useState } from "react";
import { listMyPreparations } from "@/lib/content-api";

export function useMyPublishedCards(subjectSlug = "histology") {
  const [ids, setIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    void listMyPreparations(subjectSlug)
      .then((result) => {
        if (!alive || !result.ok) return;
        const published = (result.data.items || [])
          .map((item) => item.published_card_id)
          .filter((value): value is string => Boolean(value));
        setIds(new Set(published));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [subjectSlug]);

  return ids;
}
