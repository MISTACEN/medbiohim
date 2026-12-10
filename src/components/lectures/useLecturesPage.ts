"use client";

/** Каталог лекций: поиск, фильтр модуля и группировка занятий с прогрессом. */
import { useMemo, useState } from "react";
import { listLectures, type LectureListItem } from "@/lib/api";
import { describeApiError } from "@/lib/errors";
import { useApiResource } from "@/hooks/useApiResource";
import { useLectureProgress } from "@/hooks/useLectureProgress";
import { lectureSolvedCount, lectureTaskTotal } from "@/lib/lectureProgress";
import { compareRu } from "@/lib/collation";
import { groupBySubmodule, resolveLectureSubjectKey, subjectTitle } from "@/lib/lectures/submodules";
import { type LectureRow } from "@/components/lectures/model";

export function useLecturesPage() {
  const [q, setQ] = useState("");
  const [subject, setSubject] = useState("");
  const progress = useLectureProgress();

  // У-391: каталог лекций — общий ресурс по ключу. Вкладка «Занятия» и раздел
  // «Практикум» просят один и тот же список, поэтому второй экран получает его
  // из стора без сети, а после правки контента хватает invalidate по префиксу.
  const { data, loading, error } = useApiResource<LectureListItem[]>({
    key: `lectures:catalog:${subject || "all"}`,
    fetcher: async (signal) => {
      const r = await listLectures(subject || undefined, { signal });
      if (!r.ok) throw new Error(describeApiError(r.error) || "Не удалось загрузить лекции");
      return r.data.items || [];
    },
    staleTime: 60_000,
  });
  const items = useMemo(() => (data ?? []) as LectureRow[], [data]);

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!n) return items;
    return items.filter(
      (x) =>
        String(x.title || "").toLowerCase().includes(n) ||
        String(x.topic || "").toLowerCase().includes(n) ||
        String(x.subject || x.subject_slug || "").toLowerCase().includes(n)
    );
  }, [items, q]);

  /**
   * Модуль = предмет, внутри — подмодули программы: в списке API приходит только
   * subject_slug, поэтому он ведущий, а тематические блоки берутся из реестра
   * (@/lib/lectures/submodules). Лекция без подмодуля попадает в «Прочие занятия».
   */
  const modules = useMemo(() => {
    const groups = new Map<string, LectureRow[]>();
    for (const item of filtered) {
      const key = String(item.subject || item.subject_slug || "Без модуля");
      const list = groups.get(key) ?? [];
      list.push(item);
      groups.set(key, list);
    }
    return [...groups.entries()].map(([title, lessons]) => {
      const subjectKey = resolveLectureSubjectKey(lessons[0] ?? {});
      const rows = new Map<string, { lesson: LectureRow; total: number; solved: number }>();
      for (const lesson of lessons) {
        const total = Number(lesson.task_total) || lectureTaskTotal(lesson.body_markdown);
        rows.set(lesson.id, {
          lesson,
          total,
          solved: lectureSolvedCount(lesson.id, total, progress),
        });
      }
      const submodules = groupBySubmodule(subjectKey, lessons).map((group) => {
        const groupRows = group.lectures.map((lesson) => rows.get(lesson.id)!).filter(Boolean);
        return {
          title: group.title,
          subtitle: group.subtitle ?? group.submodule?.subtitle,
          rows: groupRows,
          tasks: groupRows.reduce((sum, row) => sum + row.total, 0),
          solved: groupRows.reduce((sum, row) => sum + row.solved, 0),
        };
      });
      const all = submodules.flatMap((group) => group.rows);
      return {
        title: subjectTitle(subjectKey, title),
        submodules,
        count: all.length,
        tasks: all.reduce((sum, row) => sum + row.total, 0),
        solved: all.reduce((sum, row) => sum + row.solved, 0),
      };
    });
  }, [filtered, progress]);

  /**
   * Пункты фильтра: значением остаётся то, что понимает API (`subject` или
   * `subject_slug`), а подписью — название предмета из реестра лекций.
   * Раньше в списке висели служебные слаги («organic_chemistry») — B-026.
   */
  const subjects = useMemo(() => {
    const byValue = new Map<string, string>();
    for (const item of items) {
      const value = String(item.subject || item.subject_slug || "").trim();
      if (!value || byValue.has(value)) continue;
      byValue.set(value, subjectTitle(resolveLectureSubjectKey(item), item.subject || value));
    }
    return [...byValue.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => compareRu(a.label, b.label));
  }, [items]);

  return {
    q, setQ,
    subject, setSubject,
    loading,
    error,
    filtered,
    modules,
    subjects,
  };
}

export type LecturesPageState = ReturnType<typeof useLecturesPage>;
