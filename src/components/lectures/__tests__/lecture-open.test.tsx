import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSubjectPage } from "@/components/subjects/useSubjectPage";

/**
 * B-139: клик по лекции упирался в `/api/v1/lectures/:id` и любой отказ —
 * гейт раздела (403) или снятая с публикации запись (404) — превращался в
 * «Не удалось выполнить запрос». Лекция из каталога открывается сразу, а если
 * её там нет — отказ объясняется по коду.
 */

const api = vi.hoisted(() => ({
  getLecture: vi.fn(),
  getMaterial: vi.fn(),
  markMaterialOpened: vi.fn(async () => ({ ok: true })),
  setTopicProgress: vi.fn(async () => ({ ok: true })),
}));

vi.mock("@/lib/api", () => api);

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { groupId: "g-1" }, loading: false }),
}));

const catalog = [
  { id: "hist-01", title: "Цитология и органеллы", subject_slug: "histology", body_markdown: "# Цитология\n\nТекст лекции." },
];

const core = {
  ready: true as const,
  subjectId: "subj-1",
  slug: "histology",
  subject: { id: "subj-1", name: "Гистология", slug: "histology", course_number: 2, semester: 3 },
  modules: [],
  topicItems: [],
  plan: null,
  tests: [],
  resourceErrors: {},
};

let auxLectures: any[] = [];

vi.mock("@/components/subjects/subject-loaders", () => ({
  loadSubjectCore: vi.fn(async () => core),
  loadSubjectAux: vi.fn(async () => [
    { ok: false },
    { ok: false },
    { ok: false },
    { ok: false },
    { ok: true, data: { items: auxLectures } },
    { ok: false },
  ]),
}));

vi.mock("@/hooks/useApiRequest", async () => {
  const React = await import("react");
  return {
    useApiRequest: (fn: (signal: AbortSignal) => Promise<unknown>) => {
      const [state, setState] = React.useState<{ data: unknown; loading: boolean }>({ data: null, loading: true });
      const once = React.useRef(fn);
      React.useEffect(() => {
        let alive = true;
        Promise.resolve(once.current(new AbortController().signal))
          .then((data) => { if (alive) setState({ data, loading: false }); })
          .catch(() => { if (alive) setState({ data: null, loading: false }); });
        return () => { alive = false; };
      }, []);
      return { ...state, error: null };
    },
  };
});

function renderPage() {
  return renderHook(() => useSubjectPage({ params: Promise.resolve({ id: "histology" }) }));
}

beforeEach(() => {
  api.getLecture.mockReset();
  api.getMaterial.mockReset();
  auxLectures = catalog;
  window.history.replaceState({}, "", "/subjects/histology");
});

describe("открытие лекции (B-139)", () => {
  it("лекция из каталога открывается, даже если детальный запрос ответил 403", async () => {
    api.getLecture.mockResolvedValue({ ok: false, error: { code: "MODULE_FORBIDDEN", message: "Раздел не открыт" } });
    const { result } = renderPage();
    await waitFor(() => expect(result.current.lectures.length).toBe(1));

    act(() => result.current.openLectureById("hist-01"));

    expect(result.current.activeLecture?.id).toBe("hist-01");
    expect(result.current.activeLecture?.body_markdown).toContain("Цитология");
    expect(result.current.lectureError).toBe("");
    expect(result.current.lectureLoading).toBe(false);
  });

  it("без записи в каталоге отказ объясняется: раздел закрыт — не «не удалось»", async () => {
    auxLectures = [];
    api.getLecture.mockResolvedValue({ ok: false, error: { code: "MODULE_FORBIDDEN", message: "x" } });
    const { result } = renderPage();

    act(() => result.current.openLectureById("hist-01"));
    await waitFor(() => expect(result.current.lectureError).toContain("Раздел «Лекции» закрыт"));

    expect(result.current.activeLecture).toBeNull();
  });

  it("снятая с публикации лекция — отдельный текст, а не общий отказ", async () => {
    auxLectures = [];
    api.getLecture.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND", message: "Лекция не найдена" } });
    const { result } = renderPage();

    act(() => result.current.openLectureById("hist-09"));
    await waitFor(() => expect(result.current.lectureError).toContain("Лекция не найдена"));
    expect(result.current.lectureError).not.toContain("Не удалось выполнить запрос");
  });
});
