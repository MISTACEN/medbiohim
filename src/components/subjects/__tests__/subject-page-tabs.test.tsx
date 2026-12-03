import { act, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * B-157/B-229: страница предмета целиком — один ряд вкладок, панель связана с
 * вкладкой aria, режимы раздела живут внутри панели, а не второй строкой.
 */
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { groupId: "g-1" }, loading: false }),
}));

vi.mock("@/lib/api", () => ({
  getLecture: vi.fn(async () => ({ ok: false })),
  markMaterialOpened: vi.fn(async () => ({ ok: true })),
  setTopicProgress: vi.fn(async () => ({ ok: true })),
  listExamQuestions: vi.fn(async () => ({ ok: true, data: { items: [], topics: [], total: 0 } })),
}));

vi.mock("@/components/subjects/subject-loaders", () => ({
  loadSubjectCore: vi.fn(),
  loadSubjectAux: vi.fn(async () => null),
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

const core = {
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

async function mountPage() {
  const { default: SubjectPage } = await import("@/app/subjects/[id]/page");
  render(<SubjectPage params={Promise.resolve({ id: "physiology" })} />);
  await waitFor(() => expect(screen.getByRole("tablist")).toBeInTheDocument());
}

beforeEach(async () => {
  const { loadSubjectCore } = await import("@/components/subjects/subject-loaders");
  vi.mocked(loadSubjectCore).mockResolvedValue(core as never);
  window.history.replaceState({}, "", "/subjects/physiology?tab=progress#progress");
});

describe("страница предмета: один уровень вкладок", () => {
  it("на странице ровно один tablist, а режимы — группа внутри панели", async () => {
    await mountPage();
    expect(screen.getAllByRole("tablist")).toHaveLength(1);

    act(() => screen.getByRole("tab", { name: "Материалы" }).click());
    await waitFor(() => expect(window.location.search).toBe("?tab=lectures"));

    const panel = screen.getByRole("tabpanel");
    // Режимы «Лекции / Материалы» — внутри панели, не вторым рядом вкладок.
    const modes = within(panel).getByRole("group", { name: "Режим раздела" });
    expect(within(modes).getByRole("button", { name: "Лекции" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("tablist")).toHaveLength(1);
  });

  it("панель называет активную вкладку, aria-controls ведёт на неё", async () => {
    await mountPage();
    const tabs = screen.getAllByRole("tab");
    for (const tab of tabs) {
      expect(tab).toHaveAttribute("aria-controls", "subject-panel");
    }
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", "subject-tab-progress");
    expect(document.getElementById("subject-tab-progress")).toHaveAttribute("aria-selected", "true");
  });

  it("якорная секция раздела стоит с отступом под закреплённой шапкой", async () => {
    const scrollIntoView = vi.fn();
    // jsdom не умеет прокрутку: подменяем и смотрим, что хук её вызвал.
    (Element.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = scrollIntoView;
    await mountPage();
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());

    const section = document.getElementById("progress");
    expect(section).not.toBeNull();
    expect(section).toHaveClass("scroll-mt-24");
    expect(screen.getByRole("tabpanel")).toContainElement(section as HTMLElement);
  });

  it("стрелка влево переключает раздел и панель целиком", async () => {
    await mountPage();
    fireEventKey(screen.getByRole("tab", { name: "Прогресс" }), "ArrowLeft");
    await waitFor(() =>
      expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", "subject-tab-attestations"),
    );
    expect(screen.getByRole("tab", { name: "Экзамен · Аттестации" })).toHaveAttribute("aria-selected", "true");
    expect(window.location.search).toBe("?tab=exam");
  });

  it("с последней вкладки стрелка вправо уходит на первую", async () => {
    await mountPage();
    fireEventKey(screen.getByRole("tab", { name: "Прогресс" }), "ArrowRight");
    await waitFor(() => expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", "subject-tab-plan"));
    expect(window.location.search).toBe("?tab=plan");
  });
});

function fireEventKey(el: HTMLElement, key: string) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  el.dispatchEvent(event);
}
