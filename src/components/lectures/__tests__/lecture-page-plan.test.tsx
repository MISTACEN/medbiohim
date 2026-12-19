import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * MIGRATE-12: страница лекции ищет номер занятия в плане из API
 * (/subject-plans/:slug), а не в статическом /content/…/plan-…json.
 */

const getLecture = vi.fn();
const getSubjectPlan = vi.fn();

vi.mock("next/navigation", () => ({ useParams: () => ({ id: "lec-2" }) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/lib/api", () => ({
  getLecture: (...args: unknown[]) => getLecture(...args),
  getSubjectPlan: (...args: unknown[]) => getSubjectPlan(...args),
}));
vi.mock("@/lib/offline-lecture", () => ({
  readLecture: () => null,
  saveLecture: vi.fn(),
  savedAtLabel: () => "",
}));
vi.mock("@/components/lecture/LectureAbstractCard", () => ({ LectureAbstractCard: () => null }));

import LectureViewPage from "@/app/lectures/[id]/page";

describe("лекция: номер занятия из плана API", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock = vi.fn(() => Promise.reject(new Error("static fetch must not happen")));
    vi.stubGlobal("fetch", fetchMock);
    getLecture.mockResolvedValue({
      ok: true,
      data: { id: "lec-2", title: "Кровь", subject_slug: "physiology", body_markdown: "текст" },
    });
    getSubjectPlan.mockResolvedValue({
      ok: true,
      data: {
        plan: {
          weeks: [{ week: 2, date: "2026-09-14", lecture: "Кровь", lecture_id: "lec-2" }],
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("читает план через API и не запрашивает статику", async () => {
    render(<LectureViewPage />);

    await waitFor(() => expect(getSubjectPlan).toHaveBeenCalledWith("physiology", undefined, undefined, expect.anything()));
    await waitFor(() => expect(screen.getByText(/Проверить знание терминов/)).toBeInTheDocument());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("при отказе API страница лекции всё равно открывается", async () => {
    getSubjectPlan.mockResolvedValue({ ok: false, error: { code: "FORBIDDEN", message: "Нет доступа" } });

    render(<LectureViewPage />);

    await waitFor(() => expect(screen.getByText(/Проверить знание терминов/)).toBeInTheDocument());
    expect(screen.queryByText(/Лекция не найдена/)).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
