"use client";

/** Материалы: загрузка списка, фильтр по предмету, поиск и просмотр. */
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { listMaterials, ApiMaterial } from "@/lib/api";
import { describeApiError } from "@/lib/errors";

import { compareRu } from "@/lib/collation";

export function useMaterialsPage() {
  const searchParams = useSearchParams();
  const initialSubjectSlug = searchParams.get("subject_slug") || "";
  // Ссылка из поиска ведёт сразу к нужному материалу: заполняем и фильтр.
  const initialQuery = searchParams.get("q") || "";
  // ?fresh=1 — режим проверки: список читается из базы в обход кэша воркера.
  // Иначе правка названия материала доезжает до страницы через TTL (11.12).
  const initialFresh = searchParams.get("fresh") === "1";
  const [items, setItems] = useState<ApiMaterial[]>([]);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState(initialQuery);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState<string | null>(null);
  const [noteIsError, setNoteIsError] = useState(false);
  const [active, setActive] = useState<ApiMaterial | null>(null);

  async function load(query = q.trim()) {
    setLoading(true);
    setNote(null);
    setNoteIsError(false);
    const r = await listMaterials({
      subjectSlug: initialSubjectSlug || undefined,
      q: query || undefined,
      ...(initialFresh ? { fresh: 1 } : {}),
    });
    if (r.ok) {
      const list = r.data.items || [];
      setItems(list);
      // Глубокая ссылка из графа: сразу открываем нужный материал, не дожидаясь
      // эффекта — иначе при переходе внутри приложения окно не успевает появиться.
      const wanted = searchParams.get("open");
      const hit = wanted ? list.find((m: ApiMaterial) => String(m.id) === wanted) : null;
      if (hit) setActive(hit);
    }
    else {
      setNote(describeApiError(r.error));
      setNoteIsError(true);
    }
    setLoading(false);
  }

  useEffect(() => {
    // Не решаем «гость или нет» до bootstrap сессии: после холодной загрузки
    // in-memory токена ещё нет, и hasToken() давал ложное «Войдите» навсегда.
    // Запрос идёт всегда, а гость получает 401 и текст от describeApiError.
    void load(initialQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSubjectSlug, initialQuery]);

  // Глубокая ссылка из графа: /materials?open=<id>. Отдельный эффект, потому что
  // при переходе внутри приложения страница не перемонтируется и load() не зовётся.
  useEffect(() => {
    const wanted = searchParams.get("open");
    if (!wanted || items.length === 0) return;
    const hit = items.find((m) => String(m.id) === wanted);
    if (hit && String(active?.id || "") !== wanted) setActive(hit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, searchParams]);

  const visible = items.filter((m) => filter === "all" || String(m.subject_name || "") === filter);
  const subjectNames = Array.from(new Set(items.map((m) => String(m.subject_name || "")).filter(Boolean))).sort(compareRu);

  return {
    q, setQ,
    filter, setFilter,
    loading,
    note,
    noteIsError,
    active,
    setActive,
    load,
    visible,
    subjectNames,
  };
}

export type MaterialsPageState = ReturnType<typeof useMaterialsPage>;
