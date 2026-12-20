import { act, configure, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * B-157/B-229: страница предмета целиком — один ряд вкладок, панель связана с
 * вкладкой aria, режимы раздела живут внутри панели, а не второй строкой.
 */
// Страница предмета рендерится целиком и в jsdom-воркере занимает ~5 с — ровно
// на границе стандартного лимита. Под параллельной нагрузкой полного прогона
// тест падал по таймауту и выглядел как регресс. Лимит поднят, проверки не
// ослаблены.
vi.setConfig({ testTimeout: 20000 });
// findBy*/waitFor по умолчанию ждут 1000 мс. Вкладка «Аттестации» грузится
// динамическим импортом: под параллельной нагрузкой полного прогона секунды не
// хватало и тест падал на «не нашёл region», хотя отдельно проходил 5/5.
configure({ asyncUtilTimeout: 8000 });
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
  getSubjectPlan: vi.fn(async () => ({
    ok: true,
    data: {
      plan: {
        subject: "Физиология",
        weeks: [{ week: 1, date: "2099-01-10", lecture: "Введение" }],
      },
    },
  })),
  markMaterialOpened: vi.fn(async () => ({ ok: true })),
  setTopicProgress: vi.fn(async () => ({ ok: true })),
  listExamQuestions: vi.fn(async () => ({ ok: true, data: { items: [], topics: [], total: 0 } })),
  listAttestations: vi.fn(async () => ({ ok: true, data: { items: [] } })),
  listTicketBanks: vi.fn(async () => ({ ok: true, data: { items: [] } })),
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
  // Снапшот секций применяется эффектом после готовности ядра: до этого
  // пустые разделы («План», «Тесты») ещё выглядят доступными. Стрелка с
  // «Прогресса» успевала уйти на «План» вместо первой доступной вкладки.
  // Ждём, пока пустые разделы станут disabled, — тогда порядок резолва
  // промисов и загрузка jsdom-воркера на результат не влияют.
  await waitFor(() => {
    expect(screen.getByRole("tab", { name: "План" })).toBeDisabled();
    expect(screen.getByRole("tab", { name: "Тесты" })).toBeDisabled();
  });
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
    expect(screen.getByRole("tab", { name: "Аттестации" })).toHaveAttribute("aria-selected", "true");
    // Один раздел «Аттестации» вместо «Экзамен · Аттестации».
    expect(window.location.search).toContain("tab=attestations");
    expect(window.location.search).not.toContain("tab=exam");
  });

  it("старый адрес ?tab=exam открывает «Аттестации» с типом «Экзамен»", async () => {
    window.history.replaceState({}, "", "/subjects/physiology?tab=exam");
    await mountPage();
    await waitFor(() => expect(window.location.search).toContain("kind=exam"));
    expect(window.location.search).toContain("tab=attestations");
    expect(screen.getByRole("tab", { name: "Аттестации" })).toHaveAttribute("aria-selected", "true");
    // kind=exam из старого адреса дошёл до оси типов работ.
    // Вкладка грузится динамически (next/dynamic): ждём её появления.
    expect(await screen.findByRole("region", { name: "Аттестации" })).toBeInTheDocument();
    const kinds = await screen.findByRole("group", { name: "Что сдаёшь" });
    expect(within(kinds).getByRole("button", { name: /Коллоквиумы/ })).toBeInTheDocument();
  });

  it("старый адрес ?tab=colloquium&section=cns открывает коллоквиум нужного раздела", async () => {
    window.history.replaceState({}, "", "/subjects/physiology?tab=colloquium&section=cns");
    await mountPage();
    await waitFor(() => expect(window.location.search).toContain("kind=colloquium"));
    expect(window.location.search).toContain("section=cns");
    expect(screen.getByRole("tab", { name: "Аттестации" })).toHaveAttribute("aria-selected", "true");
    // Раздел из старого адреса дошёл до коллоквиума, а не открылся первый.
    await waitFor(() => expect(screen.getByRole("heading", { name: "ЦНС" })).toBeInTheDocument());
  });

  it("с последней вкладки стрелка вправо уходит на первую доступную", async () => {
    await mountPage();
    // У-279: в этой фикстуре у предмета нет плана/тестов/прогресса — пустые
    // разделы disabled, поэтому «первая» = первая доступная (Занятия),
    // а не «План». Пустые разделы по-прежнему объявляются, но не активны.
    expect(screen.getByRole("tab", { name: "Занятия" })).toBeEnabled();
    fireEventKey(screen.getByRole("tab", { name: "Прогресс" }), "ArrowRight");
    await waitFor(() => expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", "subject-tab-lessons"));
    expect(window.location.search).toBe("?tab=lessons");
  });
});

function fireEventKey(el: HTMLElement, key: string) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  el.dispatchEvent(event);
}
