"use client";

import { useEffect, useMemo, useState } from "react";
import { getProgress } from "@/lib/api";
import { describeApiError } from "@/lib/errors";
import { KR_DATE_DEFAULT, progressOf, HISTOLOGY_PROGRAM } from "@/lib/study/program";
import { useStudentAgenda } from "@/lib/study/agenda";
import type { AgendaItem } from "@/lib/study/agenda";

import { DONE_KEY, KR_KEY, daysBetween, isoTodayLocal, readJson, type ProgressPayload } from "./study-hub-model";
import { useStudyAside } from "./use-study-aside";
import { useStudySession } from "./useStudySession";

/**
 * Данные хаба «Учёба»: прогресс с API, отметки плана подготовки и дата КР
 * из localStorage, лента «Ближайшее» (buildAgenda), правая колонка (B-238)
 * и единый гейт сессии (B-236).
 *
 * Все защищённые источники (прогресс, лента, правая колонка) включаются только
 * когда AuthProvider уже знает пользователя. Пока сессия проверяется или её нет,
 * запросы не уходят — иначе истёкший токен давал пачку 401 до готовности сессии.
 */
export function useStudyHub() {
  const session = useStudySession();
  const ready = session.ready;

  const [progress, setProgress] = useState<ProgressPayload | null>(null);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [krDate, setKrDate] = useState(KR_DATE_DEFAULT);
  const [today, setToday] = useState("");
  const [progressLoading, setProgressLoading] = useState(true);
  const [progressError, setProgressError] = useState("");
  const [prepTarget, setPrepTarget] = useState<AgendaItem | null>(null);
  const [planTarget, setPlanTarget] = useState<AgendaItem | null>(null);

  const { agenda, academic, assignments, loading: agendaLoading } = useStudentAgenda({ enabled: ready });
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

  useEffect(() => {
    if (!ready) {
      setProgress(null);
      setProgressError("");
      setProgressLoading(false);
      return;
    }
    let cancelled = false;
    setProgressLoading(true);
    setProgressError("");
    void getProgress(undefined, session.groupId ?? undefined).then((result) => {
      if (cancelled) return;
      if (result.ok) setProgress(result.data as ProgressPayload);
      else setProgressError(describeApiError(result.error));
      setProgressLoading(false);
    });
    return () => { cancelled = true; };
  }, [ready, session.groupId]);

  const studyProgress = useMemo(() => progressOf(HISTOLOGY_PROGRAM, done), [done]);
  const academicDebts = academic?.debts?.length ?? 0;
  const totalDebts = assignments.filter((item) => item.status !== "passed").length + academicDebts;
  const overall = progress?.overall_pct ?? null;
  const homework = progress?.homework;
  const tests = progress?.tests;
  const homeworkPct = homework && homework.total > 0 ? Math.round((homework.done / homework.total) * 100) : 0;
  const testsPct = tests && tests.attempts > 0 ? Math.round(((tests.finished ?? 0) / tests.attempts) * 100) : 0;
  const daysLeft = krDate && today ? daysBetween(krDate, today) : 0;
  const loading = agendaLoading || progressLoading;

  return {
    session, ready, authLoading: session.status === "loading", loggedIn, loading,
    progress, progressLoading, progressError,
    krDate, daysLeft, today,
    agenda, agendaLoading, academic, assignments,
    aside,
    prepTarget, setPrepTarget, planTarget, setPlanTarget,
    studyProgress, academicDebts, totalDebts,
    overall, homework, tests, homeworkPct, testsPct,
  };
}

export type StudyHubView = ReturnType<typeof useStudyHub>;
