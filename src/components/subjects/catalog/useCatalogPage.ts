"use client";

/** Каталог предметов: фильтры курса/семестра, поиск, группировка по категориям. */
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { listCurriculumPlan, listSubjects } from "@/lib/api";
import { getScheduleMeta } from "@/lib/api/schedule";
import { describeApiError } from "@/lib/errors";
import { useApiRequest } from "@/hooks/useApiRequest";
import { subjectCategory } from "@/lib/subjectCategories";
import { compareRu } from "@/lib/collation";
import { CATEGORY_ORDER, dedupeSubjects, mapPlanPositions, type ExamWindow, type Item, type PlanPosition, type Tool } from "@/components/subjects/catalog/model";

export function useCatalogPage() {
  const { user } = useAuth();
  const [course, setCourse] = useState<number | "">(user?.course ?? "");
  const [semester, setSemester] = useState<number | "">(user?.semester ?? "");
  const [q, setQ] = useState("");
  // Окна экзаменационных сессий по курсам/семестрам — для подсветки предметов с близкой аттестацией
  const [examWindows, setExamWindows] = useState<Record<string, ExamWindow[]>>({});

  useEffect(() => {
    let alive = true;
    getScheduleMeta()
      .then((r: any) => {
        if (!alive || !r?.ok || !r.data?.periods) return;
        const map: Record<string, ExamWindow[]> = {};
        for (const p of r.data.periods) {
          if (p.type !== "exam_session" || !p.start_date) continue;
          const key = `${p.course_number ?? ""}/${p.semester ?? ""}`;
          (map[key] ??= []).push({ start: p.start_date, end: p.end_date || p.start_date, title: p.title || "Сессия" });
        }
        for (const k of Object.keys(map)) map[k].sort((a, b) => a.start.localeCompare(b.start));
        setExamWindows(map);
      })
      .catch(() => { /* подсветка не критична */ });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (user?.course != null) setCourse(user.course);
    if (user?.semester != null) setSemester(user.semester);
  }, [user?.course, user?.semester]);

  const [needsAuth, setNeedsAuth] = useState(false);

  const { data, loading } = useApiRequest<{ items: Item[]; tools: Tool[]; note: string | null }>(async () => {
    try {
      const courseArg = course === "" ? undefined : course;
      const semesterArg = semester === "" ? undefined : semester;
      // У-388: один запрос /subjects на страницу каталога (второй,
      // /subjects-catalog, удалён). CURR-API-UI: параллельно спрашиваем план —
      // он отдаёт ВСЕ позиции выбранного курса, включая пустые. Если план-режим
      // ещё не поднят (404 и т.п.) — работаем по-старому, только по /subjects.
      const [planResult, listResult] = await Promise.all([
        listCurriculumPlan(courseArg, semesterArg).catch(() => null as any),
        listSubjects(courseArg, semesterArg),
      ]);

      // Гость: /api/v1/subjects закрыт сессией. Раньше это выглядело как
      // «Ничего не найдено» — теперь страница честно предлагает войти.
      const authFailed = (r: any) =>
        !!r && r.ok === false && (r.error?.code === "UNAUTHORIZED" || r.error?.code === "FORBIDDEN");
      const gate = authFailed(listResult) || authFailed(planResult);
      setNeedsAuth(gate);
      if (gate) return { items: [], tools: [], note: null };

      const legacyItems: Item[] =
        listResult?.ok && (listResult.data?.items || []).length > 0
          ? dedupeSubjects(
              (listResult.data.items || []).map((s: any) => ({
                ...s,
                category: subjectCategory(s.name, s.slug),
                slug: s.slug || s.id,
              }))
            )
          : [];

      const planData: any = planResult?.ok ? planResult.data : null;
      const planList = Array.isArray(planData?.positions)
        ? planData.positions
        : Array.isArray(planData?.items)
          ? planData.items
          : null;
      const positions: PlanPosition[] | null = planList ? (planList as PlanPosition[]) : null;

      if (positions) {
        const planItems = mapPlanPositions(positions);
        // Активные предметы вне плана (например, math/physics) не теряем:
        // добавляем только те, чьего контейнера/позиции в плане нет.
        const planSubjectIds = new Set(planItems.map((p) => p.subject_id).filter(Boolean));
        const planKey = (s: Item) =>
          `${String(s.name || "").trim().toLowerCase()}|${s.course_number ?? ""}|${s.semester ?? ""}`;
        const planNames = new Set(planItems.map(planKey));
        const extras = legacyItems.filter((s) => !planSubjectIds.has(s.id) && !planNames.has(planKey(s)));
        // Пустой список позиций — нормальное состояние плана, а не ошибка БД.
        return { items: [...planItems, ...extras], tools: [], note: null };
      }

      if (listResult?.ok) {
        // Пустой результат (курсы 3–6, семестр без строк) — не «БД недоступна».
        return { items: legacyItems, tools: [], note: null };
      }
      return { items: [], tools: [], note: describeApiError(listResult?.error) };
    } catch {
      return { items: [], tools: [], note: "Не удалось загрузить предметы" };
    }
  }, [course, semester]);

  const items = useMemo(() => data?.items ?? [], [data]);
  const tools = data?.tools ?? [];
  const note = data?.note ?? null;

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(
      (s) =>
        s.name.toLowerCase().includes(needle) ||
        (s.blurb || "").toLowerCase().includes(needle) ||
        (s.category || "").toLowerCase().includes(needle)
    );
  }, [items, q]);

  const grouped = useMemo(() => {
    const map = new Map<string, Item[]>();
    for (const s of filtered) {
      const cat = s.category || "Другое";
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(s);
    }
    const order = [...CATEGORY_ORDER];
    // Категории вне CATEGORY_ORDER раньше молча пропадали со страницы.
    for (const cat of map.keys()) if (!order.includes(cat)) order.push(cat);
    const byName = (a: Item, b: Item) => compareRu(a.name, b.name);
    return order
      .filter((c) => map.has(c))
      .map((c) => ({ category: c, items: map.get(c)!.slice().sort(byName) }));
  }, [filtered]);

  const sems = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  function openTutor(name: string) {
    try { sessionStorage.setItem("tutor_prefill", `Объясни тему по предмету «${name}»`); } catch { /* ignore */ }
  }

  return {
    course, setCourse,
    semester, setSemester,
    q, setQ,
    examWindows,
    items,
    tools,
    note,
    needsAuth,
    filtered,
    grouped,
    sems,
    loading,
    openTutor,
  };
}

export type CatalogPageState = ReturnType<typeof useCatalogPage>;
