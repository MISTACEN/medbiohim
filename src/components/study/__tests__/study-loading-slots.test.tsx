import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * QA-07: слоты #day-goal и #minute-session на /study есть в разметке сразу,
 * ещё до hub.ready, и показывают скелетоны с aria-busy — без сдвига страницы.
 */

const { hubStub, nullComponent } = vi.hoisted(() => {
  const hubStub = {
    session: { status: "loading", ready: false, signedIn: false, userId: null, groupId: null },
    ready: false,
    authLoading: true,
    loggedIn: false,
    loading: true,
    progress: null,
    progressLoading: false,
    progressError: "",
    krDate: null,
    daysLeft: 0,
    today: "2026-12-20",
    agenda: [],
    agendaLoading: true,
    academic: null,
    assignments: [],
    aside: {
      presence: { data: null, loading: true, error: null },
      summary: { data: null, loading: true, error: null },
      streak: { data: null, loading: true, error: null },
      quests: { data: null, loading: true, error: null },
      badges: { data: null, loading: true, error: null },
      league: { data: null, loading: true, error: null },
      activity: { data: null, loading: true, error: null },
      srs: { data: null, loading: true, error: null },
      card: { data: null, loading: true, error: null },
      loading: true,
      reload: () => {},
    },
    prepTarget: null,
    setPrepTarget: () => {},
    planTarget: null,
    setPlanTarget: () => {},
    sources: {},
    refreshToken: 0,
    studyProgress: { done: 0, total: 0 },
    academicDebts: 0,
    totalDebts: 0,
    overall: null,
    homework: undefined,
    tests: undefined,
    homeworkPct: 0,
    testsPct: 0,
  };
  const nullComponent = () => null;
  return { hubStub, nullComponent };
});

vi.mock("@/components/study/useStudyHub", () => ({ useStudyHub: () => hubStub }));
vi.mock("@/components/study/StudySummaryHeader", () => ({ StudySummaryHeader: nullComponent }));
vi.mock("@/components/study/TodayPlan", () => ({ TodayPlan: nullComponent }));
vi.mock("@/components/study/AgendaTimeline", () => ({ AgendaTimeline: nullComponent }));
vi.mock("@/components/study/PresenceBadge", () => ({ PresenceBadge: nullComponent }));
vi.mock("@/components/study/WeakTopics", () => ({ WeakTopics: nullComponent }));
vi.mock("@/components/study/SrsDueCard", () => ({ SrsDueCard: nullComponent }));
vi.mock("@/components/study/LeagueCard", () => ({ LeagueCard: nullComponent }));
vi.mock("@/components/study/RecentActivity", () => ({ RecentActivity: nullComponent }));
vi.mock("@/components/study/StreakHeatmap", () => ({ StreakHeatmap: nullComponent }));
vi.mock("@/components/study/DailyCard", () => ({ DailyCard: nullComponent }));
vi.mock("@/components/study/DailyQuests", () => ({ DailyQuests: nullComponent }));
vi.mock("@/components/study/BadgeCollection", () => ({ BadgeCollection: nullComponent }));
vi.mock("@/components/study/StudyAssistant", () => ({ StudyAssistant: nullComponent }));
vi.mock("@/components/study/PrepChecklist", () => ({ PrepChecklist: nullComponent }));
vi.mock("@/components/study/PrepPlan", () => ({ PrepPlan: nullComponent }));
vi.mock("@/components/study/ExamAgent", () => ({ default: nullComponent }));
vi.mock("@/components/learning/AcademicSection", () => ({ AcademicSection: nullComponent }));
vi.mock("@/components/learning/AssignmentsSection", () => ({ AssignmentsSection: nullComponent }));
vi.mock("@/components/learning/ProgressSection", () => ({ ProgressSection: nullComponent }));
vi.mock("@/components/learning/StudySection", () => ({ StudySection: nullComponent }));

import StudyPage from "@/app/study/page";

describe("QA-07: слоты /study до hub.ready", () => {
  it("оба слота есть в разметке, а карточки показывают скелетоны с aria-busy", () => {
    const { container } = render(<StudyPage />);

    expect(document.getElementById("day-goal")).not.toBeNull();
    expect(document.getElementById("minute-session")).not.toBeNull();

    const minuteSlot = document.getElementById("minute-session");
    expect(minuteSlot?.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(container.querySelectorAll('[aria-busy="true"]').length).toBeGreaterThanOrEqual(1);
  });
});
