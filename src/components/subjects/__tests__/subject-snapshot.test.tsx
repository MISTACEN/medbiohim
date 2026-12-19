import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-280 / У-281: карточка предмета держит состояние одним SubjectSnapshot, а
 * при смене subjectId (params маршрута) старые данные не остаются.
 */

const api = vi.hoisted(() => ({
  getLecture: vi.fn(async () => ({ ok: false })),
  getMaterial: vi.fn(async () => ({ ok: false })),
  getProgress: vi.fn(),
  getSubject: vi.fn(),
  getSubjectGradebook: vi.fn(),
  getSubjectPlan: vi.fn(),
  getSubjectPlanProgress: vi.fn(),
  listLectures: vi.fn(),
  listMaterials: vi.fn(),
  listSubjectsCatalog: vi.fn(),
  listTests: vi.fn(),
  markMaterialOpened: vi.fn(async () => ({ ok: true })),
  setTopicProgress: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/api", () => api);
vi.mock("@/lib/content-api", () => ({ listSubjectMaterials: vi.fn() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { groupId: "g-1" }, loading: false }),
}));

const loaders = vi.hoisted(() => ({ loadSubjectCore: vi.fn(), loadSubjectAux: vi.fn() }));
vi.mock("@/components/subjects/subject-loaders", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/subjects/subject-loaders")>();
  return {
    ...actual,
    loadSubjectCore: (args: unknown) => loaders.loadSubjectCore(args),
    loadSubjectAux: (args: unknown) => loaders.loadSubjectAux(args),
  };
});

import { useSubjectPage } from "@/components/subjects/useSubjectPage";
import { snapshotFromCore, snapshotWithAux } from "@/components/subjects/useSubjectCardSnapshot";

const lecA = { id: "lec-a", title: "Лекция A", subject_slug: "physiology" };
const lecB = { id: "lec-b", title: "Лекция B", subject_slug: "histology" };

const coreA = {
  ready: true as const,
  subjectId: "subj-a",
  slug: "physiology",
  subject: { id: "subj-a", name: "Физиология", slug: "physiology" },
  modules: [],
  topicItems: [],
  plan: null,
  tests: [{ id: "t-a", title: "Тест A" }],
  resourceErrors: {},
};

const coreB = {
  ready: true as const,
  subjectId: "subj-b",
  slug: "histology",
  subject: { id: "subj-b", name: "Гистология", slug: "histology" },
  modules: [],
  topicItems: [],
  plan: null,
  tests: [{ id: "t-b", title: "Тест B" }],
  resourceErrors: {},
};

const auxA = [
  { ok: false },
  { ok: false },
  { ok: false },
  { ok: false },
  { ok: true, data: { items: [lecA] } },
  { ok: false },
];
const auxB = [
  { ok: false },
  { ok: false },
  { ok: false },
  { ok: false },
  { ok: true, data: { items: [lecB] } },
  { ok: false },
];

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, "", "/subjects/subj-a");
  loaders.loadSubjectAux.mockImplementation(async ({ subjectId }: { subjectId?: string }) =>
    subjectId === "subj-a" ? auxA : subjectId === "subj-b" ? auxB : null,
  );
});

describe("У-280: состояние карточки — один SubjectSnapshot", () => {
  it("ядро и вспомогательные панели собираются в секции снапшота", async () => {
    loaders.loadSubjectCore.mockResolvedValue(coreA);
    const { result } = renderHook(() =>
      useSubjectPage({ params: Promise.resolve({ id: "subj-a" }) }),
    );

    await waitFor(() => expect(result.current.subject?.id).toBe("subj-a"));
    await waitFor(() => expect(result.current.lectures).toHaveLength(1));

    const snap = result.current.snapshot;
    expect(snap.subjectId).toBe("subj-a");
    expect(snap.slug).toBe("physiology");
    expect(snap.sections.plan).toMatchObject({ status: "empty", count: 0 });
    expect(snap.sections.tests).toMatchObject({ status: "ok", count: 1 });
    expect(snap.sections.lectures).toMatchObject({ status: "ok", count: 1 });
    expect(snap.sections.gradebook).toMatchObject({ status: "error", count: 0 });
    // Ошибки ресурсов — часть того же снапшота, а не отдельный словарь.
    expect(result.current.resourceErrors).toBe(snap.resourceErrors);
  });

  it("ошибка плана попадает в секцию plan и в resourceErrors", () => {
    const snap = snapshotFromCore({
      subjectId: "subj-x",
      slug: "physiology",
      plan: null,
      tests: [],
      resourceErrors: { plan: "План недоступен" },
    });
    expect(snap.sections.plan).toMatchObject({ status: "error", error: "План недоступен" });
    expect(snap.resourceErrors.plan).toBe("План недоступен");
  });

  it("auxLoad дополняет начальный снапшот, не теряя ошибок", () => {
    let snap = snapshotFromCore({
      subjectId: "subj-x",
      slug: "histology",
      plan: null,
      tests: [],
      resourceErrors: { plan: "План недоступен" },
    });
    snap = snapshotWithAux(snap, auxB);
    expect(snap.resourceErrors.plan).toBe("План недоступен");
    expect(snap.sections.lectures).toMatchObject({ status: "ok", count: 1 });
    expect(snap.sections.materials).toMatchObject({ status: "error" });
  });
});

describe("У-281: сброс состояния при смене subjectId", () => {
  it("при смене params старые данные предмета не остаются", async () => {
    let resolveB: ((core: typeof coreB) => void) | null = null;
    loaders.loadSubjectCore.mockImplementation(async ({ params }: { params: Promise<{ id: string }> }) => {
      const { id } = await params;
      if (id === "subj-a") return coreA;
      return new Promise<typeof coreB>((resolve) => {
        resolveB = resolve;
      });
    });

    const paramsA = Promise.resolve({ id: "subj-a" });
    const { result, rerender } = renderHook(
      ({ params }) => useSubjectPage({ params }),
      { initialProps: { params: paramsA } },
    );

    await waitFor(() => expect(result.current.subject?.id).toBe("subj-a"));
    await waitFor(() => expect(result.current.lectures).toHaveLength(1));
    expect(result.current.tests.map((t: any) => t.id)).toEqual(["t-a"]);

    // Переход на другой предмет: новый предмет ещё грузится.
    rerender({ params: Promise.resolve({ id: "subj-b" }) });

    await waitFor(() => expect(result.current.subject).toBeNull());
    expect(result.current.tests).toEqual([]);
    expect(result.current.lectures).toEqual([]);
    expect(result.current.subjectMissing).toBe(false);
    // Снапшот уже про новый предмет, старые секции — «loading».
    expect(result.current.snapshot.subjectId).toBe("subj-b");
    expect(result.current.snapshot.sections.tests.status).toBe("loading");
    expect(result.current.snapshot.sections.lectures.status).toBe("loading");

    // Пришёл ответ по новому предмету — данные только его.
    await act(async () => {
      resolveB?.(coreB);
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.subject?.id).toBe("subj-b"));
    expect(result.current.tests.map((t: any) => t.id)).toEqual(["t-b"]);
    await waitFor(() => expect(result.current.lectures.map((l: any) => l.id)).toEqual(["lec-b"]));
    expect(result.current.snapshot.sections.tests).toMatchObject({ status: "ok", count: 1 });
  });
});
