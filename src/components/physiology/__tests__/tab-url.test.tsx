import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSubjectPage } from "@/components/subjects/useSubjectPage";
import { loadSubjectCore } from "@/components/subjects/subject-loaders";

/**
 * B-107: раздел страницы предмета живёт в URL.
 *
 * Проверяем три обещания реестра: ?tab= открывает раздел, выбор раздела
 * пишется в адрес (ссылку можно отдать), «назад» возвращает предыдущий
 * раздел — без перезагрузки данных (загрузчики здесь мокаются, повторных
 * вызовов быть не должно).
 */

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { groupId: "g-1" }, loading: false }),
}));

vi.mock("@/lib/api", () => ({
  getLecture: vi.fn(async () => ({ ok: false })),
  markMaterialOpened: vi.fn(async () => ({ ok: true })),
  setTopicProgress: vi.fn(async () => ({ ok: true })),
}));

vi.mock("@/components/subjects/subject-loaders", () => ({
  loadSubjectCore: vi.fn(),
  loadSubjectAux: vi.fn(async () => null),
}));

// Настоящий useApiRequest тянет сеть; здесь достаточно один раз выполнить
// загрузчик и отдать данные в состояние.
vi.mock("@/hooks/useApiRequest", async () => {
  const React = await import("react");
  return {
    useApiRequest: (fn: (signal: AbortSignal) => Promise<unknown>) => {
      const [state, setState] = React.useState<{ data: unknown; loading: boolean }>({ data: null, loading: true });
      const once = React.useRef(fn);
      React.useEffect(() => {
        let alive = true;
        Promise.resolve(once.current(new AbortController().signal))
          .then((data) => {
            if (alive) setState({ data, loading: false });
          })
          .catch(() => {
            if (alive) setState({ data: null, loading: false });
          });
        return () => {
          alive = false;
        };
      }, []);
      return { ...state, error: null };
    },
  };
});

const physiologyCore = {
  ready: true as const,
  subjectId: "subj-1",
  slug: "physiology",
  subject: { id: "subj-1", name: "Физиология", slug: "physiology", course_number: 2, semester: 3 },
  modules: [],
  topicItems: [],
  plan: null,
  tests: [],
  resourceErrors: {},
};

const histologyCore = {
  ...physiologyCore,
  subjectId: "subj-2",
  slug: "histology",
  subject: { id: "subj-2", name: "Гистология", slug: "histology", course_number: 2, semester: 3 },
};

function renderPage() {
  return renderHook(() => useSubjectPage({ params: Promise.resolve({ id: "physiology" }) }));
}

beforeEach(() => {
  vi.mocked(loadSubjectCore).mockResolvedValue(physiologyCore as never);
  window.history.replaceState({}, "", "/subjects/physiology");
});

describe("вкладка предмета в URL (B-107)", () => {
  it("открывает раздел из ?tab=", async () => {
    window.history.replaceState({}, "", "/subjects/physiology?tab=progress#progress");
    const { result } = renderPage();
    await waitFor(() => expect(result.current.tab).toBe("progress"));
  });

  it("выбор раздела попадает в адрес — ссылку можно отдать", async () => {
    const { result } = renderPage();
    await waitFor(() => expect(result.current.subject?.slug).toBe("physiology"));

    act(() => result.current.selectTab("tests"));

    expect(window.location.search).toBe("?tab=tests");
    expect(result.current.tab).toBe("tests");
  });

  it("«назад/вперёд» возвращает раздел из адреса, без повторной загрузки", async () => {
    const { result } = renderPage();
    await waitFor(() => expect(result.current.subject?.slug).toBe("physiology"));
    const loadsAfterMount = vi.mocked(loadSubjectCore).mock.calls.length;

    act(() => result.current.selectTab("progress"));
    expect(result.current.tab).toBe("progress");

    // Браузер вернул предыдущий адрес и прислал popstate.
    act(() => {
      window.history.replaceState({}, "", "/subjects/physiology?tab=tests#tests");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(result.current.tab).toBe("tests");
    // Данные уже загружены: раздел переключается без новых запросов.
    expect(vi.mocked(loadSubjectCore).mock.calls.length).toBe(loadsAfterMount);
  });

  it("«Материалы» открывают свой первый подраздел, и он же стоит в адресе", async () => {
    const { result } = renderPage();
    await waitFor(() => expect(result.current.subject?.slug).toBe("physiology"));

    act(() => result.current.openGroup("materials"));

    // B-169: «Лекции» теперь есть у каждого предмета, включая физиологию,
    // поэтому URL и активный подраздел совпадают.
    expect(window.location.search).toBe("?tab=lectures");
    expect(result.current.tab).toBe("lectures");
    expect(result.current.subnav.map((item) => item.label)).toContain("Лекции");

    // Другой предмет ведёт себя так же — расхождений между предметами нет.
    vi.mocked(loadSubjectCore).mockResolvedValue(histologyCore as never);
    const other = renderPage();
    await waitFor(() => expect(other.result.current.subject?.slug).toBe("histology"));
    act(() => other.result.current.openGroup("materials"));
    expect(other.result.current.tab).toBe("lectures");
  });
});
