import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-212: секции страницы «Учёба» получают academic и assignments пропсами от
 * хаба, а не собственным состоянием.
 *
 * Что держим:
 *  1. внутри провайдера секция не делает ни одного запроса и показывает данные
 *     снимка, а не свои;
 *  2. «Долги» в шапке и в секции считаются по одному объекту (иначе два числа
 *     расходятся, как в баге до У-212);
 *  3. вне провайдера секция сама берёт снимок из общего кэша (разовые страницы
 *     без хаба не ломаются), но гейт сессии по-прежнему соблюдается.
 */

const api = vi.hoisted(() => ({
  getAcademicState: vi.fn(),
  getStudentPlanner: vi.fn(),
  listMyAssignments: vi.fn(),
}));

vi.mock("@/lib/api/misc", () => ({ getAcademicState: (...args: unknown[]) => api.getAcademicState(...args) }));
vi.mock("@/lib/api/schedule", () => ({ getStudentPlanner: (...args: unknown[]) => api.getStudentPlanner(...args) }));
vi.mock("@/lib/api/homeworks", () => ({ listMyAssignments: (...args: unknown[]) => api.listMyAssignments(...args) }));

import { resetStudyDataCache, type StudySources } from "@/lib/study/study-data";
import { StudyDataProvider, useStudyData } from "@/components/study/study-data-context";

const ok = <T,>(data: T) => ({ ok: true as const, data, requestId: "test" });

function snapshot(overrides: Partial<StudySources> = {}): StudySources {
  return {
    academic: { debts: [], upcoming: [], weak_topics: [], recommendations: [], session: null, plan: null, metrics: { debts: 2 } },
    planner: { homeworks: [] },
    assignments: [
      { id: "a1", topic: "Отработка 1", subject: "Гистология", status: "passed" },
      { id: "a2", topic: "Отработка 2", subject: "Гистология", status: "pending" },
    ],
    loading: false,
    error: null,
    fetchedAt: Date.now(),
    refresh: () => {},
    ...overrides,
  } as StudySources;
}

/** Секция как на странице: читает снимок и считает свои «Долги». */
function Section() {
  const shared = useStudyData();
  const assignmentDebts = shared.assignments.filter((item) => item.status !== "passed").length;
  const academicDebts = shared.academic?.metrics?.debts ?? 0;
  return (
    <p data-testid="section">
      долги секции: {assignmentDebts + academicDebts}; отработок: {shared.assignments.length}
    </p>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  resetStudyDataCache();
  api.getAcademicState.mockResolvedValue(ok({ debts: [], upcoming: [], weak_topics: [], recommendations: [], session: null, plan: null, metrics: { debts: 0 } }));
  api.getStudentPlanner.mockResolvedValue(ok({ homeworks: [] }));
  api.listMyAssignments.mockResolvedValue(ok({ items: [] }));
});

describe("У-212: секции на снимке хаба", () => {
  it("внутри провайдера секция не делает запросов и показывает данные снимка", async () => {
    render(
      <StudyDataProvider value={snapshot()}>
        <Section />
      </StudyDataProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("section")).toHaveTextContent("долги секции: 3"));
    expect(screen.getByTestId("section")).toHaveTextContent("отработок: 2");
    expect(api.getAcademicState).not.toHaveBeenCalled();
    expect(api.getStudentPlanner).not.toHaveBeenCalled();
    expect(api.listMyAssignments).not.toHaveBeenCalled();
  });

  it("шапка и секция считают «Долги» по одному снимку", async () => {
    const shared = snapshot();
    const headerDebts =
      shared.assignments.filter((item) => item.status !== "passed").length +
      (shared.academic?.metrics?.debts ?? 0);

    render(
      <StudyDataProvider value={shared}>
        <Section />
      </StudyDataProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("section")).toHaveTextContent(`долги секции: ${headerDebts}`));
    expect(headerDebts).toBe(3);
  });

  it("вне провайдера секция берёт снимок сама — ровно один запрос на источник", async () => {
    render(<Section />);

    await waitFor(() => expect(api.listMyAssignments).toHaveBeenCalledTimes(1));
    expect(api.getAcademicState).toHaveBeenCalledTimes(1);
    expect(api.getStudentPlanner).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId("section")).toHaveTextContent("отработок: 0"));
  });

  it("вне провайдера с гейтом сессии (enabled=false) запросов нет", async () => {
    function GatedSection() {
      const shared = useStudyData({ enabled: false });
      return <p data-testid="gated">загрузка: {String(shared.loading)}</p>;
    }

    render(<GatedSection />);

    await waitFor(() => expect(screen.getByTestId("gated")).toHaveTextContent("загрузка: false"));
    expect(api.getAcademicState).not.toHaveBeenCalled();
    expect(api.listMyAssignments).not.toHaveBeenCalled();
  });
});
