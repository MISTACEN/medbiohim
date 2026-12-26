import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getSubject: vi.fn(),
  getSubjectPlan: vi.fn(),
  listSubjectsCatalog: vi.fn(),
  getSubjectGradebook: vi.fn(),
  getProgress: vi.fn(),
  getSubjectPlanProgress: vi.fn(),
  listLectures: vi.fn(),
  listMaterials: vi.fn(),
  listTestsAll: vi.fn(),
}));

vi.mock("@/lib/api", () => api);
vi.mock("@/lib/content-api", () => ({ listSubjectMaterials: vi.fn() }));

import {
  loadSubjectCore,
  SubjectAuthRequiredError,
} from "@/components/subjects/subject-loaders";

const ok = (data: unknown) => ({ ok: true as const, data, requestId: "test" });
const fail = (code: string) => ({
  ok: false as const,
  error: { code, message: code },
  requestId: "test",
});

function call(overrides: Partial<Parameters<typeof loadSubjectCore>[0]> = {}) {
  return loadSubjectCore({
    params: Promise.resolve({ id: "physiology" }),
    authLoading: false,
    signal: new AbortController().signal,
    ...overrides,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  api.listSubjectsCatalog.mockResolvedValue(ok({ items: [{ id: "s1", name: "Физиология", slug: "physiology" }] }));
  api.getSubject.mockResolvedValue(ok({ id: "s1", name: "Физиология", slug: "physiology" }));
  api.getSubjectPlan.mockResolvedValue(ok({ weeks: [] }));
});

describe("W58-AUTH-GATE-NOAUTHWAIT", () => {
  it("не ждёт /auth/me, если маркер cookie-сессии уже есть", async () => {
    let releaseCatalog!: (value: ReturnType<typeof ok>) => void;
    api.listSubjectsCatalog.mockReturnValue(new Promise((resolve) => { releaseCatalog = resolve; }));

    const pending = call({ authLoading: true, sessionMarker: true });
    // Promise.all уже стартовал: ни один из двух core-запросов не должен быть
    // удержан authLoading-гейтом.
    await vi.waitFor(() => expect(api.listSubjectsCatalog).toHaveBeenCalledTimes(1));
    expect(api.getSubject).toHaveBeenCalledTimes(1);

    releaseCatalog(ok({ items: [{ id: "s1", name: "Физиология", slug: "physiology" }] }));
    await expect(pending).resolves.toMatchObject({ ready: true, subjectId: "s1" });
  });

  it("без маркера сохраняет защитный гейт до завершения bootstrap", async () => {
    await expect(call({ authLoading: true, sessionMarker: false })).resolves.toEqual({ ready: false });
    expect(api.listSubjectsCatalog).not.toHaveBeenCalled();
    expect(api.getSubject).not.toHaveBeenCalled();
  });

  it("401 превращает ранний ответ в явный auth-required, а не в 404", async () => {
    api.listSubjectsCatalog.mockResolvedValue(fail("UNAUTHORIZED"));

    await expect(call({ authLoading: true, sessionMarker: true }))
      .rejects.toBeInstanceOf(SubjectAuthRequiredError);
  });
});
