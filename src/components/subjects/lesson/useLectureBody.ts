"use client";

import { useEffect } from "react";
import { getLecture } from "@/lib/api/content";

/**
 * У-377: каталог лекций отдаёт строку без тела (ради скорости и кэша), поэтому
 * читалка темы догружает текст детальным `GET /lectures/:id` и подмешивает его в
 * строку списка. Без этого экран занятия рендерил пустую лекцию.
 *
 * Вынесено из контроллера страницы темы: там этот эффект занимал 14 строк и
 * выводил контроллер за бюджет (329 при потолке 309), хотя к логике страницы
 * отношения не имеет — только к лекции.
 */
export function useLectureBody<T extends { id?: unknown }>(
  lecture: { id?: unknown; body_markdown?: unknown } | null | undefined,
  setLectures: (updater: (prev: T[]) => T[]) => void,
): void {
  const id = String(lecture?.id || "");
  const hasBody = Boolean(String(lecture?.body_markdown || "").trim());

  useEffect(() => {
    if (!id || hasBody) return;
    let alive = true;
    void (getLecture(id) as Promise<unknown>)
      .then((result) => {
        const payload = ((result as { ok?: boolean; data?: { lecture?: unknown } })?.ok
          ? (result as { data?: { lecture?: unknown } }).data?.lecture ||
            (result as { data?: unknown }).data
          : null) as Record<string, unknown> | null;
        if (!alive || !payload) return;
        setLectures((prev) =>
          prev.map((item) =>
            String((item as { id?: unknown }).id) === id ? ({ ...item, ...payload } as T) : item,
          ),
        );
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id, hasBody, setLectures]);
}
