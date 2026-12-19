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
  getScheduleMeta: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  listSubjects: (...args: unknown[]) => apiMocks.listSubjects(...args),
  listSubjectsCatalog: (...args: unknown[]) => apiMocks.listSubjectsCatalog(...args),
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
