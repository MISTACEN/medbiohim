"use client";

/**
 * У-280 / У-281: состояние карточки предмета одним снапшотом.
 *
 * Вместо разрозненных `resourceErrors` и статусов по секциям карточка держит
 * один `SubjectSnapshot` (секции + ошибки ресурсов). При смене предмета в
 * маршруте снапшот и данные сбрасываются, чтобы старый предмет не «протекал»
 * в новый (У-281).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  emptySubjectSnapshot,
  resetSnapshotOnSubjectChange,
  upsertSection,
  type ResourceErrors,
  type SectionState,
  type SubjectSnapshot,
} from "@/modules/subjects";

/** Секции карточки, которые попадают в снапшот (У-280). */
export type SubjectCardSection =
  | "plan"
  | "tests"
  | "gradebook"
  | "materials"
  | "progress"
  | "materialsRich"
  | "lectures"
  | "planProgress";

/** Результат одной вспомогательной загрузки → состояние секции (У-280). */
function auxSection(id: SubjectCardSection, result: any, count: number): SectionState {
  if (!result) return { id, status: "empty", count: 0 };
  if (!result.ok) {
    return {
      id,
      status: "error",
      error: result.error?.message || "Не удалось загрузить раздел",
      count: 0,
    };
  }
  return { id, status: count > 0 ? "ok" : "empty", count };
}

/** Ядро карточки → один снапшот секций и ошибок ресурсов (У-280). */
export function snapshotFromCore(core: {
  subjectId: string;
  slug: string;
  plan: { weeks?: unknown[] } | null;
  tests: unknown[];
  /** Каталог тестов ещё грузится во второй волне: секция «loading», не «empty». */
  testsLoading?: boolean;
  resourceErrors: ResourceErrors;
}): SubjectSnapshot {
  const weeks = core.plan?.weeks?.length ?? 0;
  const planError = core.resourceErrors?.plan;
  const testsError = core.resourceErrors?.tests;
  let snapshot = emptySubjectSnapshot(core.subjectId, core.slug);
  snapshot = upsertSection(snapshot, "plan", {
    id: "plan",
    status: planError ? "error" : weeks > 0 ? "ok" : "empty",
    error: planError,
    count: weeks,
  });
  snapshot = upsertSection(snapshot, "tests", {
    id: "tests",
    status: core.testsLoading ? "loading" : testsError ? "error" : core.tests.length > 0 ? "ok" : "empty",
    error: testsError,
    count: core.tests.length,
  });
  return { ...snapshot, resourceErrors: { ...(core.resourceErrors || {}) } };
}

/** Этап 2 (auxLoad) → тот же снапшот, секции дополняются (У-280). */
export function snapshotWithAux(snapshot: SubjectSnapshot, auxLoad: any[]): SubjectSnapshot {
  const [gb, mm, pg, mr, ll, pp, tt] = auxLoad || [];
  const count = (result: any, pick: (data: any) => number) =>
    result?.ok ? pick(result.data) : 0;
  let next = snapshot;
  next = upsertSection(next, "gradebook", auxSection("gradebook", gb, count(gb, (d) => d?.items?.length ?? 0)));
  next = upsertSection(next, "materials", auxSection("materials", mm, count(mm, (d) => d?.items?.length ?? 0)));
  next = upsertSection(next, "progress", auxSection("progress", pg, count(pg, (d) => (d ? 1 : 0))));
  next = upsertSection(next, "materialsRich", auxSection("materialsRich", mr, count(mr, (d) => d?.items?.length ?? 0)));
  next = upsertSection(next, "lectures", auxSection("lectures", ll, count(ll, (d) => d?.items?.length ?? 0)));
  next = upsertSection(next, "planProgress", auxSection("planProgress", pp, count(pp, (d) => d?.items?.length ?? 0)));
  // Каталог тестов из второй волны: секция и ошибка ресурса обновляются вместе.
  if (tt) {
    next = upsertSection(next, "tests", auxSection("tests", tt, count(tt, (d) => d?.items?.length ?? 0)));
    const resourceErrors = { ...next.resourceErrors };
    if (tt.ok) delete resourceErrors.tests;
    else resourceErrors.tests = tt.error?.message || "Не удалось загрузить тесты.";
    next = { ...next, resourceErrors };
  }
  return next;
}

/**
 * У-281: id предмета из `params` маршрута. Сравнение по значению, а не по
 * объекту промиса: новый промис с тем же id сменой предмета не считается.
 */
export function useSubjectRouteId(params: Promise<{ id: string }>): string {
  const [routeId, setRouteId] = useState("");
  useEffect(() => {
    let alive = true;
    Promise.resolve(params)
      .then((resolved) => {
        if (alive && resolved?.id) setRouteId(String(resolved.id));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [params]);
  return routeId;
}

/** Контроллер снапшота карточки предмета (У-280 / У-281). */
export function useSubjectCardSnapshot() {
  const [snapshot, setSnapshot] = useState<SubjectSnapshot>(() => emptySubjectSnapshot("", ""));

  /** Смена предмета: секции снова «loading», ошибки и счётчики чисты (У-281). */
  const resetFor = useCallback((subjectId: string, slug: string) => {
    setSnapshot((current) => resetSnapshotOnSubjectChange(current, subjectId, slug));
  }, []);

  /** Ядро загружено: собираем снапшот целиком одним обновлением (У-280). */
  const applyCore = useCallback((core: Parameters<typeof snapshotFromCore>[0]) => {
    setSnapshot(snapshotFromCore(core));
  }, []);

  /** Вспомогательные панели: обновляем секции того же снапшота (У-280). */
  const applyAux = useCallback((auxLoad: any[]) => {
    setSnapshot((current) => snapshotWithAux(current, auxLoad));
  }, []);

  /** Ошибка ресурса — часть снапшота, а не отдельный словарь (У-281). */
  const setResourceError = useCallback((key: string, message: string) => {
    setSnapshot((current) => ({
      ...current,
      resourceErrors: { ...current.resourceErrors, [key]: message },
    }));
  }, []);

  const clearResourceError = useCallback((key: string) => {
    setSnapshot((current) => {
      if (!(key in current.resourceErrors)) return current;
      const next = { ...current.resourceErrors };
      delete next[key];
      return { ...current, resourceErrors: next };
    });
  }, []);

  return useMemo(
    () => ({
      snapshot,
      resourceErrors: snapshot.resourceErrors,
      resetFor,
      applyCore,
      applyAux,
      setResourceError,
      clearResourceError,
    }),
    [snapshot, resetFor, applyCore, applyAux, setResourceError, clearResourceError],
  );
}
