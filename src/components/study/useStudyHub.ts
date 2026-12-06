"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { KR_DATE_DEFAULT, progressOf, HISTOLOGY_PROGRAM } from "@/lib/study/program";
import { useStudentAgenda } from "@/lib/study/agenda";
import type { AgendaItem } from "@/lib/study/agenda";
import { useStudyProgress } from "@/lib/study/study-data";

import { DONE_KEY, KR_KEY, daysBetween, isoTodayLocal, readJson } from "./study-hub-model";
import { useStudyAside } from "./use-study-aside";
import { useStudySession } from "./useStudySession";

/**
 * Данные хаба «Учёба»: прогресс с API, отметки плана подготовки и дата КР
 * из localStorage, лента «Ближайшее» (buildAgenda), правая колонка (B-238)
 * и единый гейт сессии (B-236).
 *
 * Ф6-01: сеть живёт в `lib/study/study-data.ts`. Хаб и секции страницы
 * (подготовка, отработки, учебный план) читают один и тот же снимок, поэтому
 * на /study ровно один запрос на источник, а не по одному на каждый блок.
 *
 * Все защищённые источники включаются только когда AuthProvider уже знает
 * пользователя: пока сессия проверяется или её нет, запросы не уходят.
 */
export function useStudyHub() {
  const session = useStudySession();
  const ready = session.ready;

  const [done, setDone] = useState<Record<string, boolean>>({});
  const [krDate, setKrDate] = useState(KR_DATE_DEFAULT);
  const [today, setToday] = useState("");
  const [prepTarget, setPrepTarget] = useState<AgendaItem | null>(null);
  const [planTarget, setPlanTarget] = useState<AgendaItem | null>(null);

  const {
    agenda,
    academic,
    assignments,
    loading: agendaLoading,
    fetchedAt,
    refresh: refreshAgenda,
  } = useStudentAgenda({ enabled: ready });
  const progress = useStudyProgress({ enabled: ready, scope: session.userId, groupId: session.groupId ?? null });
  const aside = useStudyAside({ enabled: ready, userId: session.userId });

  // Сессия живёт в HttpOnly-куке, поэтому hasToken() (legacy localStorage)
  // всегда false и уже вошедшему студенту показывалось «Войти».
  const loggedIn = session.signedIn;

  useEffect(() => {
    setDone(readJson<Record<string, boolean>>(DONE_KEY, {}));
    const saved = readJson<string>(KR_KEY, KR_DATE_DEFAULT);
    setKrDate(/^\d{4}-\d{2}-\d{2}$/.test(saved) ? saved : KR_DATE_DEFAULT);
    setToday(isoTodayLocal());
  }, []);

  const refreshProgress = progress.refresh;
  const reloadAside = aside.reload;
  /** «Обновить» в шапке: сбрасывает кэш источников, каждый уходит один раз. */
  const refresh = useCallback(() => {
    refreshAgenda();
    refreshProgress();
    reloadAside();
  }, [refreshAgenda, refreshProgress, reloadAside]);

  const payload = progress.data;
  const studyProgress = useMemo(() => progressOf(HISTOLOGY_PROGRAM, done), [done]);
  const academicDebts = academic?.debts?.length ?? 0;
  const totalDebts = assignments.filter((item) => item.status !== "passed").length + academicDebts;
  const overall = payload?.overall_pct ?? null;
  const homework = payload?.homework;
  const tests = payload?.tests;
  const homeworkPct = homework && homework.total > 0 ? Math.round((homework.done / homework.total) * 100) : 0;
  const testsPct = tests && tests.attempts > 0 ? Math.round(((tests.finished ?? 0) / tests.attempts) * 100) : 0;
  const daysLeft = krDate && today ? daysBetween(krDate, today) : 0;
  const loading = agendaLoading || progress.loading;

  return {
    session, ready, authLoading: session.status === "loading", loggedIn, loading,
    progress: payload, progressLoading: progress.loading, progressError: progress.error,
    /** Время сборки снимка (мс): 0 — ещё не собрано. */
    dataFetchedAt: Math.max(fetchedAt, progress.fetchedAt),
    krDate, daysLeft, today,
    agenda, agendaLoading, academic, assignments,
    aside,
    prepTarget, setPrepTarget, planTarget, setPlanTarget,
    studyProgress, academicDebts, totalDebts,
    overall, homework, tests, homeworkPct, testsPct,
    refresh,
  };
}

export type StudyHubView = ReturnType<typeof useStudyHub>;
