import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-388: каталог /subjects делает один запрос /subjects на страницу — второй
 * запрос (/subjects-catalog) за тем же списком удалён. Поведение сохранено:
 * гость видит приглашение войти, ошибка отдаётся текстом, дубли склеиваются.
 */
const authMock = vi.hoisted(() => ({
  state: {
    user: { id: "u1", course: 2, semester: 3 } as { id: string; course?: number; semester?: number } | null,
  },
}));
vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => authMock.state }));

const apiMocks = vi.hoisted(() => ({
  listSubjects: vi.fn(),
  listSubjectsCatalog: vi.fn(),
  listCurriculumPlan: vi.fn(),
  getScheduleMeta: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  listSubjects: (...args: unknown[]) => apiMocks.listSubjects(...args),
  listSubjectsCatalog: (...args: unknown[]) => apiMocks.listSubjectsCatalog(...args),
  listCurriculumPlan: (...args: unknown[]) => apiMocks.listCurriculumPlan(...args),
}));
vi.mock("@/lib/api/schedule", () => ({
  getScheduleMeta: (...args: unknown[]) => apiMocks.getScheduleMeta(...args),
}));

import { useCatalogPage } from "@/components/subjects/catalog/useCatalogPage";

const ok = <T,>(data: T) => ({ ok: true as const, data, requestId: "test" });

beforeEach(() => {
  vi.clearAllMocks();
  authMock.state = { user: { id: "u1", course: 2, semester: 3 } };
  apiMocks.listSubjects.mockResolvedValue(ok({ items: [] }));
  apiMocks.listSubjectsCatalog.mockResolvedValue(ok({ items: [] }));
  // По умолчанию план-режим ещё не поднят (404) — каталог работает по /subjects.
  apiMocks.listCurriculumPlan.mockResolvedValue({
    ok: false,
    error: { code: "NOT_FOUND", message: "Not found" },
    requestId: "test",
  });
  apiMocks.getScheduleMeta.mockResolvedValue(ok({ periods: [] }));
});

describe("useCatalogPage: один запрос /subjects (У-388)", () => {
  it("делает один listSubjects и не зовёт listSubjectsCatalog", async () => {
    apiMocks.listSubjects.mockResolvedValue(
      ok({
        items: [
          { id: "s1", name: "Физиология", slug: "physiology", course_number: 2, semester: 3, control_type: "exam" },
        ],
      }),
    );

    const { result } = renderHook(() => useCatalogPage());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(apiMocks.listSubjects).toHaveBeenCalledTimes(1);
    expect(apiMocks.listSubjects).toHaveBeenCalledWith(2, 3);
    expect(apiMocks.listSubjectsCatalog).not.toHaveBeenCalled();
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0]).toMatchObject({ id: "s1", slug: "physiology", category: "Естественно-научные" });
    expect(result.current.note).toBeNull();
  });

  it("401 по-прежнему включает приглашение войти", async () => {
    apiMocks.listSubjects.mockResolvedValue({
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Требуется вход" },
      requestId: "test",
    });

    const { result } = renderHook(() => useCatalogPage());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.needsAuth).toBe(true);
    expect(result.current.note).toBeNull();
    expect(apiMocks.listSubjects).toHaveBeenCalledTimes(1);
    expect(apiMocks.listSubjectsCatalog).not.toHaveBeenCalled();
  });

  it("ошибка БД отдаётся текстом, а не «Ничего не найдено»", async () => {
    apiMocks.listSubjects.mockResolvedValue({
      ok: false,
      error: { code: "DB_UNAVAILABLE", message: "Subjects unavailable" },
      requestId: "test",
    });

    const { result } = renderHook(() => useCatalogPage());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.needsAuth).toBe(false);
    expect(result.current.note).toBeTruthy();
    expect(result.current.items).toHaveLength(0);
  });
});

describe("useCatalogPage: план-режим (CURR-API-UI)", () => {
  const position = (over: Record<string, unknown> = {}) => ({
    id: "p1",
    subjectId: "s-empty",
    name: "Акушерство и гинекология",
    courseNumber: 4,
    semester: 7,
    specialtySlug: "mbh",
    stream: null,
    credits: 3,
    hoursTotal: 108,
    controlType: "Экзамен",
    fillState: "empty",
    subjectSlug: null,
    ...over,
  });

  it("курс 3–6: пустая позиция плана — карточка со статусом, без «БД недоступны»", async () => {
    authMock.state = { user: { id: "u1", course: 4, semester: 7 } };
    apiMocks.listSubjects.mockResolvedValue(ok({ items: [] }));
    apiMocks.listCurriculumPlan.mockResolvedValue(ok({ positions: [position()] }));

    const { result } = renderHook(() => useCatalogPage());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(apiMocks.listCurriculumPlan).toHaveBeenCalledWith(4, 7);
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0]).toMatchObject({
      id: "s-empty",
      plan_id: "p1",
      fill_state: "empty",
      total_hours: 108,
      credits: 3,
      control_type: "Экзамен",
    });
    expect(result.current.note).toBeNull();
  });

  it("пустой план и пустой /subjects — нормальное пустое состояние, не ошибка", async () => {
    authMock.state = { user: { id: "u1", course: 5, semester: 9 } };
    apiMocks.listSubjects.mockResolvedValue(ok({ items: [] }));
    apiMocks.listCurriculumPlan.mockResolvedValue(ok({ positions: [] }));

    const { result } = renderHook(() => useCatalogPage());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.items).toHaveLength(0);
    expect(result.current.note).toBeNull();
    expect(result.current.needsAuth).toBe(false);
  });

  it("без план-режима пустой /subjects больше не пишет «данные из основной БД недоступны»", async () => {
    authMock.state = { user: { id: "u1", course: 4, semester: 7 } };
    apiMocks.listSubjects.mockResolvedValue(ok({ items: [] }));
    apiMocks.listCurriculumPlan.mockResolvedValue({
      ok: false,
      error: { code: "NOT_FOUND", message: "Not found" },
      requestId: "test",
    });

    const { result } = renderHook(() => useCatalogPage());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.items).toHaveLength(0);
    expect(result.current.note).toBeNull();
  });

  it("активные предметы вне плана не теряются", async () => {
    authMock.state = { user: { id: "u1", course: 2, semester: 3 } };
    apiMocks.listSubjects.mockResolvedValue(
      ok({
        items: [
          { id: "s-empty", name: "Акушерство и гинекология", slug: "akush", course_number: 4, semester: 7 },
          { id: "s-phys", name: "Физика", slug: "physics", course_number: 2, semester: 3 },
        ],
      }),
    );
    apiMocks.listCurriculumPlan.mockResolvedValue(ok({ positions: [position()] }));

    const { result } = renderHook(() => useCatalogPage());
    await waitFor(() => expect(result.current.loading).toBe(false));

    const ids = result.current.items.map((s) => s.id);
    expect(ids).toContain("s-empty");
    expect(ids).toContain("s-phys");
    expect(ids.filter((id) => id === "s-empty")).toHaveLength(1);
  });

  it("два семестра одной дисциплины в плане не склеиваются", async () => {
    authMock.state = { user: { id: "u1", course: 2, semester: 3 } };
    apiMocks.listSubjects.mockResolvedValue(ok({ items: [] }));
    apiMocks.listCurriculumPlan.mockResolvedValue(
      ok({
        positions: [
          position({ id: "p1", subjectId: "s1", name: "Биохимия", courseNumber: 2, semester: 3 }),
          position({ id: "p2", subjectId: "s2", name: "Биохимия", courseNumber: 2, semester: 4 }),
        ],
      }),
    );

    const { result } = renderHook(() => useCatalogPage());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.items).toHaveLength(2);
    expect(result.current.items.map((s) => s.plan_id)).toEqual(["p1", "p2"]);
  });

  it("401 план-эндпоинта тоже включает приглашение войти", async () => {
    apiMocks.listSubjects.mockResolvedValue(ok({ items: [] }));
    apiMocks.listCurriculumPlan.mockResolvedValue({
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Требуется вход" },
      requestId: "test",
    });

    const { result } = renderHook(() => useCatalogPage());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.needsAuth).toBe(true);
    expect(result.current.note).toBeNull();
  });

  it("фактический ответ pack-213 (items[], snake_case, content_status, subject.slug) тоже читается", async () => {
    authMock.state = { user: { id: "u1", course: 3, semester: 5 } };
    apiMocks.listSubjects.mockResolvedValue(ok({ items: [] }));
    apiMocks.listCurriculumPlan.mockResolvedValue(
      ok({
        items: [
          {
            plan_id: "plan-uuid-1",
            position_key: "c3s5-p041-patofiziologiya",
            specialty_slug: "mbh",
            stream: null,
            course_number: 3,
            semester: 5,
            name: "Патофизиология",
            control_type: "Экзамен",
            total_hours: 144,
            credits: 4,
            subject_id: "sub-pf",
            subject: { id: "sub-pf", name: "Патофизиология", slug: "pathophysiology", is_active: false },
            content_status: "empty",
            has_content: false,
          },
        ],
        count: 1,
      }),
    );

    const { result } = renderHook(() => useCatalogPage());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0]).toMatchObject({
      id: "sub-pf",
      plan_id: "plan-uuid-1",
      fill_state: "empty",
      total_hours: 144,
      credits: 4,
      control_type: "Экзамен",
      slug: "pathophysiology",
    });
  });
});
