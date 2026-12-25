import { describe, expect, it, vi } from "vitest";

/**
 * Ф1-17 / B-251: несуществующий предмет должен давать 404-экран, а не пустую
 * оболочку предмета. Отличить его от сбоя сети может только тип ошибки, поэтому
 * `loadSubjectCore` бросает `SubjectNotFoundError` на код API `NOT_FOUND`.
 */

const api = {
  getSubject: vi.fn(),
  listSubjectsCatalog: vi.fn(),
  getProgress: vi.fn(),
  getSubjectGradebook: vi.fn(),
  getSubjectPlan: vi.fn(),
  getSubjectPlanProgress: vi.fn(),
  listLectures: vi.fn(),
  listMaterials: vi.fn(),
  listTests: vi.fn(),
};
vi.mock("@/lib/api", () => ({
  getSubject: (...a: unknown[]) => api.getSubject(...a),
  listSubjectsCatalog: (...a: unknown[]) => api.listSubjectsCatalog(...a),
  getProgress: (...a: unknown[]) => api.getProgress(...a),
  getSubjectGradebook: (...a: unknown[]) => api.getSubjectGradebook(...a),
  getSubjectPlan: (...a: unknown[]) => api.getSubjectPlan(...a),
  getSubjectPlanProgress: (...a: unknown[]) => api.getSubjectPlanProgress(...a),
  listLectures: (...a: unknown[]) => api.listLectures(...a),
  listMaterials: (...a: unknown[]) => api.listMaterials(...a),
  listTests: (...a: unknown[]) => api.listTests(...a),
  // CATALOG-ALL-SUBJECTS (pack-350): loadSubjectCore листает все страницы через
  // listTestsAll — оба имени ведут в тот же мок, проверки теста не меняются.
  listTestsAll: (...a: unknown[]) => api.listTests(...a),
}));
vi.mock("@/lib/content-api", () => ({ listSubjectMaterials: vi.fn() }));

import { loadSubjectCore, SubjectNotFoundError } from "@/components/subjects/subject-loaders";

const fail = (code: string) => ({ ok: false as const, error: { code, message: "нет такой записи" }, requestId: "test" });

function call() {
  return loadSubjectCore({
    params: Promise.resolve({ id: "мусор" }),
    authLoading: false,
    groupId: undefined,
    signal: new AbortController().signal,
  });
}

describe("loadSubjectCore: 404 предмета", () => {
  it("код NOT_FOUND даёт SubjectNotFoundError", async () => {
    api.getSubject.mockResolvedValue(fail("NOT_FOUND"));
    api.listSubjectsCatalog.mockResolvedValue({ ok: true, data: { items: [] }, requestId: "test" });

    await expect(call()).rejects.toBeInstanceOf(SubjectNotFoundError);
    await expect(call()).rejects.toMatchObject({ code: "SUBJECT_NOT_FOUND" });
  });

  it("сбой сети остаётся обычной ошибкой, а не 404", async () => {
    api.getSubject.mockResolvedValue(fail("NETWORK"));
    api.listSubjectsCatalog.mockResolvedValue({ ok: true, data: { items: [] }, requestId: "test" });

    const error = await call().catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(SubjectNotFoundError);
  });

  it("предмет из каталога не считается 404, даже если деталь не пришла", async () => {
    api.getSubject.mockResolvedValue(fail("NOT_FOUND"));
    api.listSubjectsCatalog.mockResolvedValue({
      ok: true,
      data: { items: [{ id: "мусор", slug: "physiology", name: "Физиология" }] },
      requestId: "test",
    });
    api.getSubjectPlan.mockResolvedValue({ ok: true, data: { weeks: [] }, requestId: "test" });
    api.listTests.mockResolvedValue({ ok: true, data: { items: [] }, requestId: "test" });
    api.getProgress.mockResolvedValue({ ok: true, data: null, requestId: "test" });

    const core: any = await call().catch((e) => e);
    expect(core).not.toBeInstanceOf(SubjectNotFoundError);
    expect(core.ready).toBe(true);
    expect(core.subject.name).toBe("Физиология");
  });
});
