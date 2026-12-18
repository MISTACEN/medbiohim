"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KR_DATE_DEFAULT, progressOf, HISTOLOGY_PROGRAM } from "@/lib/study/program";
import { useStudentAgenda } from "@/lib/study/agenda";
import type { AgendaItem } from "@/lib/study/agenda";
import { useStudyProgress } from "@/lib/study/study-data";
import type { StudySources } from "@/lib/study/study-data";
import { resetTodayPlanCache } from "@/lib/study/plan-cache";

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
  /** Счётчик для TodayPlan: «Обновить» сбрасывает кэш плана и перечитывает его. */
  const [refreshToken, setRefreshToken] = useState(0);
  /** Сервер вернул другой снимок прогресса — повод показать «данные изменились». */
  const [dataChanged, setDataChanged] = useState(false);
  const seenSnapshot = useRef<string | null>(null);

  const {
    agenda,
    academic,
    planner,
    assignments,
    loading: agendaLoading,
    error: agendaError,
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
  /** Подпись состава/статусов отработок: её смена делает снимок плана недействительным. */
  const assignmentSignature = useMemo(
    () => assignments.map((item) => `${item.id}:${item.status}`).sort().join(","),
    [assignments],
  );
  /** Подпись, от которой собран текущий снимок плана; null — ждём следующий снимок как новую базу. */
  const seenAssignments = useRef<string | null>(null);
  /** «Обновить» в шапке: сбрасывает кэш источников и плана дня, каждый уходит один раз. */
  const refresh = useCallback(() => {
    resetTodayPlanCache();
    setDataChanged(false);
    // Кнопка уже перечитала план: следующий снимок отработок — новая база,
    // иначе смена статуса после «Обновить» дала бы второй запрос плана.
    seenAssignments.current = null;
    setRefreshToken((value) => value + 1);
    refreshAgenda();
    refreshProgress();
    reloadAside();
  }, [refreshAgenda, refreshProgress, reloadAside]);

  // У-213: смена ДЗ/отработок (трекер, «Отработки») инвалидирует план дня —
  // сбрасываем кэш и просим TodayPlan перечитать план. Бейдж «данные изменились»
  // появится, только если сервер вернёт другой снимок (`generated_at`/`since`).
  // Первый полученный снимок — база, а не изменение; до него (fetchedAt = 0)
  // подпись пустая и ничего не сбрасывает.
  useEffect(() => {
    if (!ready || !fetchedAt) return;
    if (seenAssignments.current === null) {
      seenAssignments.current = assignmentSignature;
      return;
    }
    if (seenAssignments.current === assignmentSignature) return;
    seenAssignments.current = assignmentSignature;
    resetTodayPlanCache();
    setRefreshToken((value) => value + 1);
  }, [assignmentSignature, fetchedAt, ready]);

  const payload = progress.data;
  const studyProgress = useMemo(() => progressOf(HISTOLOGY_PROGRAM, done), [done]);

  // Единый счёт «Долгов»: те же числа, что показывает секция «Учебный план»
  // (state.metrics.debts), плюс незакрытые строки личного трекера. Раньше
  // шапка брала `academic.debts.length`, а секция — `metrics.debts`, и две
  // подписи «Долги» на одной странице расходились.
  const assignmentDebts = assignments.filter((item) => item.status !== "passed").length;
  const academicDebts = academic?.metrics?.debts ?? academic?.debts?.length ?? 0;
  const totalDebts = assignmentDebts + academicDebts;

  // Бейдж «данные изменились» — только факт: сервер вернул другой снимок.
  const snapshotKey = payload
    ? [payload.overall_pct ?? "", payload.homework?.done ?? "", payload.homework?.total ?? "", payload.tests?.finished ?? "", payload.tests?.attempts ?? ""].join("|")
    : "";
  useEffect(() => {
    if (!snapshotKey) return;
    if (seenSnapshot.current === null) {
      seenSnapshot.current = snapshotKey;
      return;
    }
    if (seenSnapshot.current !== snapshotKey) {
      seenSnapshot.current = snapshotKey;
      setDataChanged(true);
    }
  }, [snapshotKey]);

  const overall = payload?.overall_pct ?? null;
  const homework = payload?.homework;
  const tests = payload?.tests;
  const homeworkPct = homework && homework.total > 0 ? Math.round((homework.done / homework.total) * 100) : 0;
  const testsPct = tests && tests.attempts > 0 ? Math.round(((tests.finished ?? 0) / tests.attempts) * 100) : 0;
  const daysLeft = krDate && today ? daysBetween(krDate, today) : 0;
  const loading = agendaLoading || progress.loading;

  // У-212: снимок уходит секциям через StudyDataProvider — они получают те же
  // academic/planner/assignments, по которым шапка считает «Долги». Один
  // объект на рендер, иначе контекст дёргал бы секции на каждое изменение.
  const sources: StudySources = useMemo(
    () => ({
      academic,
      planner,
      assignments,
      loading: agendaLoading,
      error: agendaError,
      fetchedAt,
      refresh: refreshAgenda,
    }),
    [academic, planner, assignments, agendaLoading, agendaError, fetchedAt, refreshAgenda],
  );

  return {
    session, ready, authLoading: session.status === "loading", loggedIn, loading,
    progress: payload, progressLoading: progress.loading, progressError: progress.error,
    /** Время сборки снимка (мс): 0 — ещё не собрано. */
    dataFetchedAt: Math.max(fetchedAt, progress.fetchedAt),
    krDate, daysLeft, today,
    agenda, agendaLoading, academic, assignments,
    /** Снимок учебных источников для секций страницы (У-212). */
    sources,
    aside,
    prepTarget, setPrepTarget, planTarget, setPlanTarget,
    studyProgress, academicDebts, assignmentDebts, totalDebts,
    overall, homework, tests, homeworkPct, testsPct,
    /** Снимок сервера отличается от предыдущего — бейдж «данные изменились». */
    dataChanged,
    /** Инвалидация плана дня: «Обновить», смена ДЗ/отработок. */
    refreshToken,
    refresh,
  };
}

export type StudyHubView = ReturnType<typeof useStudyHub>;
