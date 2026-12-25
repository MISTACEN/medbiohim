import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * MIGRATE-12: useTopicPage берёт занятия и привязку теста (test_id) из
 * плана API /subject-plans/:slug и больше не запрашивает статический JSON
 * /content/…/plan-…json.
 */

const listSubjectsCatalog = vi.fn();
const listLectures = vi.fn();
const listTests = vi.fn();
const getSubjectPlan = vi.fn();
const getLecture = vi.fn();

vi.mock("@/lib/api", () => ({ listSubjectsCatalog: (...args: unknown[]) => listSubjectsCatalog(...args) }));
vi.mock("@/lib/api/content", () => ({
  listLectures: (...args: unknown[]) => listLectures(...args),
  getLecture: (...args: unknown[]) => getLecture(...args),
}));
// CATALOG-ALL-SUBJECTS (pack-350): хук листает все страницы через listTestsAll —
// оба имени ведут в тот же мок, проверки теста не меняются.
vi.mock("@/lib/api/tests", () => ({
  listTests: (...args: unknown[]) => listTests(...args),
  listTestsAll: (...args: unknown[]) => listTests(...args),
}));
vi.mock("@/lib/api/subjects", () => ({ getSubjectPlan: (...args: unknown[]) => getSubjectPlan(...args) }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "physiology", n: "2" }) }));

import { useTopicPage } from "../useTopicPage";

describe("useTopicPage: план из API", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock = vi.fn(() => Promise.reject(new Error("static network fetch must not happen")));
    vi.stubGlobal("fetch", fetchMock);
    listSubjectsCatalog.mockResolvedValue({ ok: true, data: { items: [{ id: "subj-1", slug: "physiology" }] } });
    listLectures.mockResolvedValue({
      ok: true,
      data: { items: [{ id: "lec-2", title: "Кровь", topic: "Занятие 2", body_markdown: "текст" }] },
    });
    listTests.mockResolvedValue({
      ok: true,
      data: { items: [{ id: "test-topic", title: "Тест занятия", topic_id: "topic-2" }] },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("берёт занятие и test_id из /subject-plans/:slug, статику не читает", async () => {
    getSubjectPlan.mockResolvedValue({
      ok: true,
      data: {
        plan: {
          subject: "Физиология",
          weeks: [
            {
              week: 2,
              date: "2026-09-14",
              lecture: "Кровь",
              lecture_id: "lec-2",
              test_id: "test-topic",
            },
          ],
        },
      },
    });

    const { result } = renderHook(() => useTopicPage());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(getSubjectPlan).toHaveBeenCalledWith("physiology");
    expect(result.current.topicTitle).toBe("Кровь");
    expect(result.current.planNote).toBe("");
    expect(result.current.topicTests.map((t) => t.id)).toEqual(["test-topic"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("при отказе API показывает пометку и не падает", async () => {
    getSubjectPlan.mockResolvedValue({ ok: false, error: { code: "FORBIDDEN", message: "Нет доступа" } });
    listLectures.mockResolvedValue({ ok: true, data: { items: [] } });
    listTests.mockResolvedValue({ ok: true, data: { items: [] } });

    const { result } = renderHook(() => useTopicPage());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe("");
    expect(result.current.planNote).toMatch(/План кафедры недоступен/);
    expect(result.current.topicTitle).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
