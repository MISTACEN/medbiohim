import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StudySummaryHeader } from "@/components/study/StudySummaryHeader";
import { STUDY_DATA_TTL_MS } from "@/lib/study/study-data";
import type { StudyHubView } from "@/components/study/useStudyHub";

/**
 * У-213/У-215/У-229: шапка /study показывает, когда собран снимок, честно
 * помечает устаревшие данные и ведёт плитками в свои разделы.
 */

function hub(patch: Partial<StudyHubView> = {}): StudyHubView {
  return {
    session: { status: "ready", ready: true, signedIn: true, userId: "u1", groupId: "g1" },
    ready: true,
    authLoading: false,
    loggedIn: true,
    loading: false,
    progress: null,
    progressLoading: false,
    progressError: "",
    dataFetchedAt: Date.now(),
    krDate: "2026-12-20",
    daysLeft: 10,
    today: "2026-12-10",
    agenda: [],
    agendaLoading: false,
    academic: null,
    assignments: [],
    aside: {
      presence: { data: null, loading: false, error: null },
      summary: { data: null, loading: false, error: null },
      streak: { data: null, loading: false, error: null },
      quests: { data: null, loading: false, error: null },
      badges: { data: null, loading: false, error: null },
      league: { data: null, loading: false, error: null },
      activity: { data: null, loading: false, error: null },
      srs: { data: null, loading: false, error: null },
      card: { data: null, loading: false, error: null },
      loading: false,
      reload: () => {},
    },
    prepTarget: null,
    setPrepTarget: () => {},
    planTarget: null,
    setPlanTarget: () => {},
    studyProgress: { done: 3, total: 10 },
    academicDebts: 2,
    assignmentDebts: 1,
    totalDebts: 3,
    overall: 42,
    homework: { total: 4, done: 1 },
    tests: { attempts: 5, finished: 4, avg_score: 70 },
    homeworkPct: 25,
    testsPct: 80,
    dataChanged: false,
    refreshToken: 0,
    refresh: vi.fn(),
    ...patch,
  } as unknown as StudyHubView;
}

/** `fmtBuildTime` берёт локальное время — сверяем по тому же алгоритму. */
function buildTime(at: number): string {
  const date = new Date(at);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("шапка /study: возраст снимка и инвалидация", () => {
  it("показывает время сборки снимка", () => {
    const at = Date.now();
    render(<StudySummaryHeader hub={hub({ dataFetchedAt: at })} />);
    expect(screen.getByTestId("study-built-at")).toHaveTextContent(`данные собраны в ${buildTime(at)}`);
  });

  it("после TTL появляется «данные старше минуты», а не тишина", () => {
    render(<StudySummaryHeader hub={hub({ dataFetchedAt: Date.now() - STUDY_DATA_TTL_MS - 5_000 })} />);
    expect(screen.getByText("данные старше минуты")).toBeInTheDocument();
  });

  it("свежий снимок без изменений не пугает бейджем", () => {
    render(<StudySummaryHeader hub={hub()} />);
    expect(screen.queryByText("данные старше минуты")).not.toBeInTheDocument();
    expect(screen.queryByText("данные изменились")).not.toBeInTheDocument();
  });

  it("«данные изменились» показывается по факту нового снимка сервера", () => {
    render(<StudySummaryHeader hub={hub({ dataChanged: true })} />);
    expect(screen.getByText("данные изменились")).toBeInTheDocument();
  });

  it("«обновить» в шапке вызывает общий refresh хаба", () => {
    const refresh = vi.fn();
    render(<StudySummaryHeader hub={hub({ refresh })} />);
    fireEvent.click(screen.getByTestId("study-freshness-refresh"));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("гостю не показываем возраст снимка", () => {
    render(<StudySummaryHeader hub={hub({ loggedIn: false, dataFetchedAt: 0 })} />);
    expect(screen.queryByTestId("study-freshness")).not.toBeInTheDocument();
  });
});

describe("шапка /study: плитки ведут в свои разделы (У-229)", () => {
  it("прогресс, тесты и долги кликабельны", () => {
    render(<StudySummaryHeader hub={hub()} />);
    expect(screen.getByRole("link", { name: /Общий прогресс/ })).toHaveAttribute("href", "/progress");
    expect(screen.getByRole("link", { name: /^Тесты/ })).toHaveAttribute("href", "/tests");
    expect(screen.getByRole("link", { name: /Долги/ })).toHaveAttribute("href", "#assignments");
  });

  it("«Долги» показывают разбивку трекер + план", () => {
    render(<StudySummaryHeader hub={hub()} />);
    expect(screen.getByText("1 в трекере + 2 по плану")).toBeInTheDocument();
  });
});
