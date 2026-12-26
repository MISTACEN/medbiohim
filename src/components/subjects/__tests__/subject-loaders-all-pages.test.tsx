import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * CATALOG-ALL-SUBJECTS (pack-350): страница предмета (loadSubjectCore) и
 * страница темы (useTopicPage) звали listTests, а он берёт только первую
 * страницу GET /tests (200 строк, has_more: true) — список тестов предмета
 * обрезался. Оба потребителя переведены на listTestsAll: здесь apiCached
 * отдаёт две страницы (2 теста + 1 тест), и оба обязаны увидеть все 3 теста.
 */

const cache = vi.hoisted(() => ({ apiCached: vi.fn() }));
const api = vi.hoisted(() => ({
  getSubject: vi.fn(),
  listSubjectsCatalog: vi.fn(),
  getSubjectPlan: vi.fn(),
  getSubjectGradebook: vi.fn(),
  getProgress: vi.fn(),
  getSubjectPlanProgress: vi.fn(),
  listLectures: vi.fn(),
  listMaterials: vi.fn(),
}));
const content = vi.hoisted(() => ({ listLectures: vi.fn(), getLecture: vi.fn(), listSubjectMaterials: vi.fn() }));
const subjects = vi.hoisted(() => ({ getSubjectPlan: vi.fn() }));

vi.mock("@/lib/api/cache", () => ({ apiCached: cache.apiCached }));

// Частичный мок: listTests/listTestsAll остаются настоящими из @/lib/api/tests,
// подменены только соседние источники данных страницы.
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getSubject: api.getSubject,
  listSubjectsCatalog: api.listSubjectsCatalog,
  getSubjectPlan: api.getSubjectPlan,
  getSubjectGradebook: api.getSubjectGradebook,
  getProgress: api.getProgress,
  getSubjectPlanProgress: api.getSubjectPlanProgress,
  listLectures: api.listLectures,
  listMaterials: api.listMaterials,
}));

vi.mock("@/lib/api/content", () => content);
vi.mock("@/lib/api/subjects", () => subjects);
vi.mock("@/lib/content-api", () => ({ listSubjectMaterials: content.listSubjectMaterials }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "physiology", n: "2" }) }));

import { loadSubjectAux, loadSubjectCore } from "@/components/subjects/subject-loaders";
import { useTopicPage } from "@/components/subjects/lesson/useTopicPage";

const row = (id: string, title: string) => ({ id, title, subject_id: "subj-1" });

const page = (items: unknown[], extra: Record<string, unknown>) => ({
  ok: true as const,
  requestId: "r-1",
  data: { items, total: 3, limit: 500, offset: 0, ...extra },
});

/** Первая страница — 2 теста и has_more: true, вторая — 1 тест и конец каталога. */
function mockTwoPages() {
  cache.apiCached.mockImplementation(async (path: string) => {
    if (String(path).includes("offset=2")) {
      return page([row("t3", "Тест третий")], { has_more: false, offset: 2 });
    }
    return page([row("t1", "Тест первый"), row("t2", "Тест второй")], { has_more: true, offset: 0 });
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockTwoPages();
});

describe("CATALOG-ALL-SUBJECTS: страница предмета видит все страницы тестов", () => {
  it("ядро не ждёт каталог тестов, а вспомогательная волна собирает обе страницы", async () => {
    api.listSubjectsCatalog.mockResolvedValue({
      ok: true,
      requestId: "r-1",
      data: { items: [{ id: "subj-1", slug: "physiology", name: "Физиология" }] },
    });
    api.getSubject.mockResolvedValue({
      ok: true,
      requestId: "r-1",
      data: { id: "subj-1", name: "Физиология", slug: "physiology" },
    });
    api.getSubjectPlan.mockResolvedValue({ ok: true, requestId: "r-1", data: { weeks: [] } });
    api.getSubjectGradebook.mockResolvedValue({ ok: true, requestId: "r-1", data: { items: [] } });
    api.getProgress.mockResolvedValue({ ok: true, requestId: "r-1", data: {} });
    api.getSubjectPlanProgress.mockResolvedValue({ ok: true, requestId: "r-1", data: { items: [] } });
    api.listLectures.mockResolvedValue({ ok: true, requestId: "r-1", data: { items: [] } });
    api.listMaterials.mockResolvedValue({ ok: true, requestId: "r-1", data: { items: [] } });
    content.listSubjectMaterials.mockResolvedValue({ ok: true, requestId: "r-1", data: { items: [] } });

    const signal = new AbortController().signal;
    const core = await loadSubjectCore({
      params: Promise.resolve({ id: "physiology" }),
      authLoading: false,
      groupId: undefined,
      signal,
    });

    expect(core.ready).toBe(true);
    if (!core.ready) return;
    // Медленный каталог тестов не держит ядро страницы.
    expect(core.testsLoading).toBe(true);
    expect(core.tests).toEqual([]);
    expect(core.resourceErrors.tests).toBeUndefined();
    expect(cache.apiCached).not.toHaveBeenCalled();

    const aux: any = await loadSubjectAux({
      subjectId: core.subjectId,
      slug: core.slug,
      subject: core.subject,
      signal,
    });
    const testsResult = aux?.[6];
    expect(testsResult?.ok).toBe(true);
    expect(testsResult.data.items.map((t: any) => t.id)).toEqual(["t1", "t2", "t3"]);
    expect(cache.apiCached).toHaveBeenCalledTimes(2);
  });
});

describe("W58-AUTH-GATE-NOAUTHWAIT: маркер cookie-сессии снимает ожидание /auth/me", () => {
  const mockCoreApi = () => {
    api.listSubjectsCatalog.mockResolvedValue({
      ok: true,
      requestId: "r-1",
      data: { items: [{ id: "subj-1", slug: "physiology", name: "Физиология" }] },
    });
    api.getSubject.mockResolvedValue({
      ok: true,
      requestId: "r-1",
      data: { id: "subj-1", name: "Физиология", slug: "physiology" },
    });
    api.getSubjectPlan.mockResolvedValue({ ok: true, requestId: "r-1", data: { weeks: [] } });
  };

  it("при маркере сессии ядро стартует даже во время authLoading", async () => {
    window.localStorage.setItem("mb_session_seen", "1");
    mockCoreApi();

    const core = await loadSubjectCore({
      params: Promise.resolve({ id: "physiology" }),
      authLoading: true,
      signal: new AbortController().signal,
    });

    expect(core.ready).toBe(true);
    expect(api.listSubjectsCatalog).toHaveBeenCalledTimes(1);
    expect(api.getSubject).toHaveBeenCalledTimes(1);
    window.localStorage.removeItem("mb_session_seen");
  });

  it("без маркера сессии ядро ждёт bootstrap, как раньше", async () => {
    mockCoreApi();

    const core = await loadSubjectCore({
      params: Promise.resolve({ id: "physiology" }),
      authLoading: true,
      signal: new AbortController().signal,
    });

    expect(core).toEqual({ ready: false });
    expect(api.listSubjectsCatalog).not.toHaveBeenCalled();
    expect(api.getSubject).not.toHaveBeenCalled();
  });
});

describe("CATALOG-ALL-SUBJECTS: страница темы видит все страницы тестов", () => {
  it("useTopicPage собирает тесты с обеих страниц, а не только первую", async () => {
    api.listSubjectsCatalog.mockResolvedValue({
      ok: true,
      requestId: "r-1",
      data: { items: [{ id: "subj-1", slug: "physiology" }] },
    });
    content.listLectures.mockResolvedValue({
      ok: true,
      requestId: "r-1",
      data: { items: [{ id: "lec-2", title: "Кровь", topic: "Занятие 2", body_markdown: "текст" }] },
    });
    content.getLecture.mockResolvedValue({ ok: false });
    subjects.getSubjectPlan.mockResolvedValue({
      ok: true,
      requestId: "r-1",
      data: { plan: { subject: "Физиология", weeks: [] } },
    });

    const { result } = renderHook(() => useTopicPage());
    await waitFor(() => expect(result.current.loading).toBe(false));

    // tests в состояние хука наружу не отдаётся — читаем их через поиск по теме.
    act(() => result.current.setQuery("тест"));

    expect(result.current.searchResults.tests.map((t) => t.id)).toEqual(["t1", "t2", "t3"]);
    expect(cache.apiCached).toHaveBeenCalledTimes(2);
  });
});
