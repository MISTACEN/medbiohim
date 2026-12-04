import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * B-239: `#plan` вёл «не туда», потому что hash отрабатывал до появления
 * секций (редирект /academic и /curriculum) и браузер больше не пробовал
 * скроллить. Здесь проверяется, что каждая ссылка шапки указывает на реально
 * отрисованную секцию, а HashScroll доводит переход после клиентского рендера.
 */

const { hubStub, nullComponent } = vi.hoisted(() => {
  const hubStub = {
  session: { status: "ready", ready: true, signedIn: true, userId: "u1", groupId: "g1" },
  ready: true,
  authLoading: false,
  loggedIn: true,
  loading: false,
  progress: null,
  progressLoading: false,
  progressError: "",
  krDate: "2026-12-20",
  daysLeft: 16,
  today: "2026-12-04",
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
vi.mock("@/components/study/DailyGoalCard", () => ({ DailyGoalCard: nullComponent }));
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
import { HashScroll } from "@/components/study/HashScroll";
import { ANCHORS, GUEST_ANCHORS, STUDY_SECTIONS } from "@/components/study/study-hub-model";

afterEach(() => {
  window.history.replaceState(null, "", "/study");
});

describe("якоря /study", () => {
  it("каждая секция реестра реально отрисована", () => {
    render(<StudyPage />);
    for (const section of STUDY_SECTIONS) {
      expect(document.getElementById(section.id), `#${section.id}`).not.toBeNull();
    }
  });

  it("каждая ссылка шапки ведёт на существующую секцию", () => {
    render(<StudyPage />);
    expect(ANCHORS.length).toBeGreaterThanOrEqual(6);
    for (const anchor of ANCHORS) {
      expect(document.getElementById(anchor.href.slice(1)), anchor.href).not.toBeNull();
    }
  });

  it("гостю остаются только чипы уже отрисованных секций", () => {
    expect(GUEST_ANCHORS.length).toBeGreaterThan(0);
    expect(GUEST_ANCHORS.every((anchor) => !anchor.sessionOnly)).toBe(true);
    expect(GUEST_ANCHORS.map((anchor) => anchor.href)).toEqual(["#today", "#timeline", "#prep"]);
  });

  it("id секций уникальны", () => {
    const ids = STUDY_SECTIONS.map((section) => section.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("HashScroll", () => {
  it("доводит скролл к секции из hash после монтирования", () => {
    const scrollTo = vi.fn();
    Object.defineProperty(window, "scrollTo", { value: scrollTo, writable: true, configurable: true });
    window.history.replaceState(null, "", "/study#plan");

    render(
      <>
        <div id="plan" />
        <HashScroll ready />
      </>,
    );

    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo.mock.calls[0][0]).toMatchObject({ top: 0 });
  });

  it("клик по чипу скроллит и не перезагружает страницу", () => {
    const scrollTo = vi.fn();
    Object.defineProperty(window, "scrollTo", { value: scrollTo, writable: true, configurable: true });

    render(
      <>
        <a href="#progress">Прогресс</a>
        <div id="progress" />
        <HashScroll ready />
      </>,
    );

    fireEvent.click(screen.getByText("Прогресс"));

    expect(scrollTo).toHaveBeenCalled();
    expect(window.location.hash).toBe("#progress");
  });
});
