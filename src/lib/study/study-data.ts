"use client";

/**
 * Единственный источник учебных данных хаба «Учёба» (Ф6-01).
 *
 * До этой точки `/study` собирала три разных источника в трёх местах:
 * `useStudentAgenda` (расписание + ДЗ + отработки), `StudySection` (ещё раз ДЗ),
 * `AssignmentsSection` (ещё раз ДЗ), `AcademicSection` (ещё раз academic) — и
 * каждая секция стреляла своим запросом при монтировании. На одном экране это
 * давало 6–8 обращений вместо 3–4.
 *
 * Теперь сеть живёт здесь: один module-level кэш с TTL и склейкой одновременных
 * вызовов (single-flight). Любой компонент /study зовёт `useStudySources()` и
 * получает те же данные, что хаб: повторный монтаж (StrictMode, чип-якорь,
 * возврат со страницы) не запускает запрос, если снимок моложе TTL.
 *
 * Правило: кэш хранит только успешные ответы. Ошибка не кэшируется — иначе
 * «Повторить» и «Обновить» показывали бы старый сбой весь TTL.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getProgress } from "@/lib/api";
import { listMyAssignments } from "@/lib/api/homeworks";
import { getAcademicState } from "@/lib/api/misc";
import { getStudentPlanner } from "@/lib/api/schedule";
import type { AcademicState, ApiResult, MyAssignment } from "@/lib/api/types";
import { describeApiError } from "@/lib/errors";

/** Свежесть снимка: минута — столько живёт план дня до бейджа «данные изменились». */
export const STUDY_DATA_TTL_MS = 60_000;

export type PlannerHomework = {
  id: string;
  title: string;
  due_date: string | null;
  subject_name: string | null;
  subject_slug: string | null;
  my_status: "done" | "pending" | "submitted" | "graded" | "returned";
  grade?: number | null;
  teacher_comment?: string | null;
};

export type StudyPlannerPayload = { homeworks: PlannerHomework[]; recovery?: unknown[] };

export type StudyProgressPayload = {
  overall_pct?: number | null;
  homework?: { total: number; done: number; percent?: number };
  tests?: { attempts: number; finished?: number; avg_score?: number | null };
  note?: string;
  degraded?: boolean;
  service_notice?: string;
  service_notice_title?: string;
};

type CacheEntry = { at: number; result: ApiResult<unknown> };

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<CacheEntry>>();

/** Ключ снимка: один студент и одна группа — один набор данных. */
export function studyDataKey(scope: string, part: "academic" | "planner" | "assignments" | "progress"): string {
  return `study:${scope}:${part}`;
}

/** Сброс кэша (кнопка «обновить», выход из аккаунта, тесты). */
export function resetStudyDataCache(prefix = "study:"): void {
  for (const key of [...cache.keys()]) if (!prefix || key.startsWith(prefix)) cache.delete(key);
  for (const key of [...inflight.keys()]) if (!prefix || key.startsWith(prefix)) inflight.delete(key);
}

/** Когда снимок был собран (мс) — для «собрано в 14:32». */
export function studyDataFetchedAt(key: string): number | null {
  return cache.get(key)?.at ?? null;
}

export type StudyFetch<T> = {
  result: ApiResult<T>;
  /** Время сборки снимка, мс. */
  fetchedAt: number;
  fromCache: boolean;
};

/**
 * Один запрос на ключ: свежий кэш отдаётся сразу, одновременные вызовы
 * ждут общий промис, ошибки не кэшируются.
 */
export async function loadStudySource<T>(
  key: string,
  factory: () => Promise<ApiResult<T>>,
  ttl = STUDY_DATA_TTL_MS,
): Promise<StudyFetch<T>> {
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < ttl) {
    return { result: cached.result as ApiResult<T>, fetchedAt: cached.at, fromCache: true };
  }
  const pending = inflight.get(key);
  if (pending) {
    const entry = await pending;
    return { result: entry.result as ApiResult<T>, fetchedAt: entry.at, fromCache: true };
  }
  const promise = factory()
    .then((result) => {
      const entry: CacheEntry = { at: Date.now(), result };
      if (result.ok) cache.set(key, entry);
      return entry;
    })
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, promise);
  const entry = await promise;
  return { result: entry.result as ApiResult<T>, fetchedAt: entry.at, fromCache: false };
}

export type StudySources = {
  academic: AcademicState | null;
  planner: StudyPlannerPayload | null;
  assignments: MyAssignment[];
  loading: boolean;
  error: string | null;
  /** Время сборки снимка, мс; 0 — ещё не собрано. */
  fetchedAt: number;
  /** Перечитать все источники: кэш сбрасывается, запрос уходит один раз. */
  refresh: () => void;
};

const EMPTY_SOURCES: Omit<StudySources, "refresh"> = {
  academic: null,
  planner: null,
  assignments: [],
  loading: true,
  error: null,
  fetchedAt: 0,
};

/**
 * academic + planner + assignments одним снимком. Один компонент = один
 * `Promise.all`; столько компонентов, сколько на странице, — всё равно три
 * сетевых запроса, потому что ключи общие.
 */
export function useStudySources(options: { enabled?: boolean; scope?: string | null } = {}): StudySources {
  const enabled = options.enabled ?? true;
  const scope = options.scope || "me";
  const [state, setState] = useState<Omit<StudySources, "refresh">>(EMPTY_SOURCES);
  const [tick, setTick] = useState(0);
  const alive = useRef(true);
  // Снимок сбрасываем только на переходе «был вход → гость», а не на первом
  // монтировании с enabled=false: иначе секция, смонтированная до готовности
  // сессии, стирала бы кэш хаба и провоцировала второй запрос.
  const wasEnabled = useRef(false);

  const refresh = useCallback(() => {
    resetStudyDataCache(`study:${scope}:`);
    setTick((value) => value + 1);
  }, [scope]);

  useEffect(() => {
    alive.current = true;
    if (!enabled) {
      if (wasEnabled.current) resetStudyDataCache(`study:${scope}:`);
      wasEnabled.current = false;
      setState({ ...EMPTY_SOURCES, loading: false });
      return () => {
        alive.current = false;
      };
    }
    wasEnabled.current = true;
    setState((current) => ({ ...current, loading: current.fetchedAt === 0, error: null }));

    const from = new Date().toISOString().slice(0, 10);
    const to = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);

    void Promise.all([
      loadStudySource(studyDataKey(scope, "academic"), () => getAcademicState()),
      loadStudySource(studyDataKey(scope, "planner"), () =>
        getStudentPlanner(from, to, undefined) as Promise<ApiResult<StudyPlannerPayload>>,
      ),
      loadStudySource(studyDataKey(scope, "assignments"), () =>
        listMyAssignments() as Promise<ApiResult<{ items?: MyAssignment[] }>>,
      ),
    ])
      .then(([academicResult, plannerResult, assignmentsResult]) => {
        if (!alive.current) return;
        const fetchedAt = Math.max(academicResult.fetchedAt, plannerResult.fetchedAt, assignmentsResult.fetchedAt);
        const failed = [academicResult.result, plannerResult.result, assignmentsResult.result].every((result) => !result.ok);
        setState((current) => ({
          // Академическое состояние не критично: без него лента всё равно собирается.
          academic: academicResult.result.ok ? academicResult.result.data : current.academic,
          planner: plannerResult.result.ok
            ? { homeworks: plannerResult.result.data?.homeworks ?? [], recovery: plannerResult.result.data?.recovery ?? [] }
            : current.planner,
          assignments: assignmentsResult.result.ok
            ? (assignmentsResult.result.data?.items ?? [])
            : current.assignments,
          loading: false,
          error: failed ? "Не удалось загрузить учебные данные" : null,
          fetchedAt: failed ? current.fetchedAt : fetchedAt,
        }));
      })
      .catch(() => {
        if (!alive.current) return;
        setState((current) => ({ ...current, loading: false, error: "Не удалось загрузить учебные данные" }));
      });

    return () => {
      alive.current = false;
    };
  }, [enabled, scope, tick]);

  return useMemo(() => ({ ...state, refresh }), [state, refresh]);
}

export type StudyProgressState = {
  data: StudyProgressPayload | null;
  loading: boolean;
  error: string | null;
  /** Время сборки снимка, мс; 0 — ещё не собрано. */
  fetchedAt: number;
  refresh: () => void;
};

/**
 * Сводный прогресс: нужен шапке /study и странице /progress. Один запрос на
 * группу — сколько бы компонентов его ни спросило.
 */
export function useStudyProgress(options: {
  enabled?: boolean;
  scope?: string | null;
  groupId?: string | null;
} = {}): StudyProgressState {
  const enabled = options.enabled ?? true;
  const scope = `${options.scope || "me"}:${options.groupId ?? "-"}`;
  const [state, setState] = useState<{ data: StudyProgressPayload | null; loading: boolean; error: string | null; fetchedAt: number }>({
    data: null,
    loading: enabled,
    error: null,
    fetchedAt: 0,
  });
  const [tick, setTick] = useState(0);
  const alive = useRef(true);

  const refresh = useCallback(() => {
    resetStudyDataCache(studyDataKey(scope, "progress"));
    setTick((value) => value + 1);
  }, [scope]);

  useEffect(() => {
    alive.current = true;
    if (!enabled) {
      setState({ data: null, loading: false, error: null, fetchedAt: 0 });
      return () => {
        alive.current = false;
      };
    }
    setState((current) => ({ ...current, loading: current.data === null, error: null }));
    void loadStudySource(studyDataKey(scope, "progress"), () =>
      getProgress(undefined, options.groupId ?? undefined) as Promise<ApiResult<StudyProgressPayload>>,
    )
      .then(({ result, fetchedAt }) => {
        if (!alive.current) return;
        if (result.ok) setState({ data: result.data, loading: false, error: null, fetchedAt });
        else setState((current) => ({ ...current, loading: false, error: describeApiError(result.error) }));
      })
      .catch(() => {
        if (!alive.current) return;
        setState((current) => ({ ...current, loading: false, error: "PROGRESS_ERROR" }));
      });

    return () => {
      alive.current = false;
    };
  }, [enabled, scope, options.groupId, tick]);

  return useMemo(() => ({ ...state, refresh }), [state, refresh]);
}
