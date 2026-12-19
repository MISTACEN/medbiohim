import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Главная и HttpOnly-сессия.
 *
 * `hasToken()` — это in-memory access-токен; после перезагрузки страницы он
 * всегда null, хотя куки mb_at/mb_rt живы. Гейт по нему давал EMPTY_BUNDLE и
 * лишний/повторный заход. Здесь проверяется, что запросы идут по факту
 * подтверждённой сессии (user из /auth/me), гость не шлёт их вовсе, а 401
 * превращается в «гостя» один раз без цикла.
 */

const authMock = vi.hoisted(() => ({
  state: {
    user: null as { id: string; name?: string; role?: string; course?: number; semester?: number; groups?: unknown[] } | null,
    loading: false,
    refresh: vi.fn(async () => {}),
  },
}));

vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => authMock.state }));

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

const apiMocks = vi.hoisted(() => ({
  getDashboard: vi.fn(),
  getAcademicState: vi.fn(),
  listSubjects: vi.fn(),
  listSubjectsCatalog: vi.fn(),
  getScheduleMeta: vi.fn(),
  generateAcademicAiPlan: vi.fn(),
}));
vi.mock("@/lib/api", () => apiMocks);

vi.mock("@/lib/home-layout", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/home-layout")>();
  return { ...actual, loadRemoteHome: vi.fn(async () => null) };
});

import { useHomeDashboard } from "@/components/home/useHomeDashboard";

const ok = <T,>(data: T) => ({ ok: true as const, data, requestId: "test" });

function stubSuccessfulBundle() {
  apiMocks.getDashboard.mockResolvedValue(
    ok({ announcements: [], homeworks: [], schedule: [], tests: [], degraded: false, degraded_sources: [], service_notice: null }),
  );
  apiMocks.getAcademicState.mockResolvedValue(ok({}));
  apiMocks.listSubjects.mockResolvedValue(ok([]));
  apiMocks.listSubjectsCatalog.mockResolvedValue(ok([]));
  apiMocks.getScheduleMeta.mockResolvedValue(ok({ periods: [] }));
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  stubSuccessfulBundle();
  authMock.state = { user: null, loading: false, refresh: vi.fn(async () => {}) };
});

describe("useHomeDashboard: cookie-сессия вместо hasToken()", () => {
  it("после /auth/me грузит главную по кукам без in-memory токена", async () => {
    authMock.state = {
      user: { id: "u1", name: "Студент", role: "student", course: 2, semester: 4, groups: [] },
      loading: false,
      refresh: authMock.state.refresh,
    };

    const { result } = renderHook(() => useHomeDashboard());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(apiMocks.getDashboard).toHaveBeenCalledTimes(1);
    expect(apiMocks.getAcademicState).toHaveBeenCalledTimes(1);
    expect(apiMocks.listSubjects).toHaveBeenCalledTimes(1);
    expect(apiMocks.getScheduleMeta).toHaveBeenCalledTimes(1);
    expect(result.current.data).not.toBeNull();
  });

  it("гостю защищённые запросы главной не уходят", async () => {
    const { result } = renderHook(() => useHomeDashboard());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(apiMocks.getDashboard).not.toHaveBeenCalled();
    expect(apiMocks.getAcademicState).not.toHaveBeenCalled();
    expect(apiMocks.listSubjects).not.toHaveBeenCalled();
    expect(apiMocks.listSubjectsCatalog).not.toHaveBeenCalled();
    expect(apiMocks.getScheduleMeta).not.toHaveBeenCalled();
  });

  it("вход после проверки сессии запускает ровно одну волну запросов", async () => {
    const { result, rerender } = renderHook(() => useHomeDashboard());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(apiMocks.getDashboard).not.toHaveBeenCalled();

    authMock.state = {
      user: { id: "u1", name: "Студент", role: "student", course: 2, semester: 4, groups: [] },
      loading: false,
      refresh: authMock.state.refresh,
    };
    rerender();

    await waitFor(() => expect(apiMocks.getDashboard).toHaveBeenCalledTimes(1));
    rerender();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(apiMocks.getDashboard).toHaveBeenCalledTimes(1);
  });

  it("401 переводит в гостя один раз и не повторяет запросы", async () => {
    const refresh = vi.fn(async () => {});
    authMock.state = {
      user: { id: "u1", name: "Студент", role: "student", course: 1, semester: 1, groups: [] },
      loading: false,
      refresh,
    };
    apiMocks.getDashboard.mockResolvedValue({
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Требуется вход" },
    });

    const { result } = renderHook(() => useHomeDashboard());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBe("Сессия истекла. Войдите заново.");
    expect(apiMocks.getDashboard).toHaveBeenCalledTimes(1);

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(apiMocks.getDashboard).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("У-388: один запрос /subjects — каталог главной из того же ответа", async () => {
    authMock.state = {
      user: { id: "u1", name: "Студент", role: "student", course: 2, semester: 4, groups: [] },
      loading: false,
      refresh: authMock.state.refresh,
    };
    apiMocks.listSubjects.mockResolvedValue(
      ok([{ id: "s1", name: "Физиология", slug: "physiology", course_number: 2, semester: 4, control_type: "exam" }]),
    );

    const { result } = renderHook(() => useHomeDashboard());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(apiMocks.listSubjects).toHaveBeenCalledTimes(1);
    expect(apiMocks.listSubjectsCatalog).not.toHaveBeenCalled();
    expect(result.current.subjectsView).toHaveLength(1);
    expect(result.current.subjectsView[0].control?.label).toBe("Экзамен");
  });
});
