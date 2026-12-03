import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * B-190: новый ?q= из шапки не перезапускал выдачу — оставалась старая.
 * B-191: поиск с поля на странице обновлял выдачу, но не URL.
 * B-215 (часть /search): предмет и тип фильтра не попадали в ссылку.
 * B-142: сбой API оставлял страницу в вечном loading без контейнера результатов.
 *
 * Контракт: URL — единственный источник истины; любое действие сначала меняет
 * адрес, а выдача считается эффектом от адреса.
 */

const api = vi.hoisted(() => ({
  search: vi.fn(),
  suggest: vi.fn(),
}));

vi.mock("next/navigation", async () => {
  const store = await import("./nav-store");
  return {
    useRouter: () => store.nav,
    useSearchParams: store.useMockSearchParams,
  };
});

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock("@/lib/features-api", () => ({
  globalSearch: api.search,
  suggestSearch: api.suggest,
}));

vi.mock("@/lib/api", () => ({
  listSubjectsCatalog: async () => ({
    ok: true,
    data: { items: [{ name: "Гистология, цитология", slug: "histology" }] },
  }),
}));

vi.mock("@/components/search/model", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("@/components/search/model");
  return {
    ...actual,
    loadLectureIndex: async () => [],
    searchLectures: () => [],
    withLibrary: (items: unknown[]) => items,
    librarySuggestions: () => [],
  };
});

import { buildSearchUrl, readSearchParams, useSearchPage } from "@/components/search/useSearchPage";
import { SearchForm } from "@/components/search/SearchForm";
import { SearchResults } from "@/components/search/SearchResults";
import { nav } from "./nav-store";

type Hit = {
  id: string;
  title: string;
  snippet: string;
  subject: string;
  subject_slug: string | null;
  topic: string;
  type: string;
  score: number;
  has_answer: boolean;
  href: string;
};

function hit(query: string): Hit {
  return {
    id: "id-" + query,
    title: "Результат: " + query,
    snippet: "",
    subject: "",
    subject_slug: null,
    topic: "",
    type: "preparation",
    score: 1,
    has_answer: false,
    href: "/atlas/" + encodeURIComponent(query),
  };
}

function okResult(query: string) {
  return { ok: true as const, data: { items: [hit(query)], total: 1, examples: [] } };
}

function Probe() {
  const page = useSearchPage();
  return (
    <div>
      <span data-testid="q">{page.q}</span>
      <span data-testid="type">{page.typeFilter}</span>
      <span data-testid="subject">{page.subjectSlug}</span>
      <span data-testid="loading">{String(page.loading)}</span>
      <span data-testid="url-q">{nav.read("q")}</span>
      {page.error && <p data-testid="error">{page.error}</p>}
      <SearchForm page={page} />
      {page.searched && !page.loading && <SearchResults page={page} />}
    </div>
  );
}

async function submitQuery(value: string) {
  const input = screen.getByLabelText("Поисковый запрос");
  fireEvent.change(input, { target: { value } });
  // submit формы, а не клик: кнопка «Найти» disabled, пока идёт предыдущий запрос
  fireEvent.submit(input.closest("form")!);
}

describe("useSearchPage: URL как источник истины", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    nav.reset("");
    api.search.mockImplementation(async (query: string) => okResult(query));
    api.suggest.mockResolvedValue({ ok: true, data: { items: [], hint: "", examples: [] } });
  });

  it("заход по ссылке сразу показывает выдачу из q", async () => {
    nav.reset("q=" + encodeURIComponent("кровь"));
    render(<Probe />);
    expect(await screen.findByText("Результат: кровь")).toBeInTheDocument();
    expect(screen.getByLabelText("Поисковый запрос")).toHaveValue("кровь");
  });

  it("новый запрос с поля страницы меняет и URL, и выдачу (B-191)", async () => {
    nav.reset("q=" + encodeURIComponent("кровь"));
    render(<Probe />);
    await screen.findByText("Результат: кровь");

    await submitQuery("сердце");

    await waitFor(() => expect(nav.read("q")).toBe("сердце"));
    expect(await screen.findByText("Результат: сердце")).toBeInTheDocument();
    expect(screen.queryByText("Результат: кровь")).not.toBeInTheDocument();
    expect(api.search).toHaveBeenLastCalledWith("сердце", expect.objectContaining({ limit: 30 }));
  });

  it("«назад» возвращает и адрес, и выдачу, и поле ввода (B-190/B-191)", async () => {
    nav.reset("q=" + encodeURIComponent("кровь"));
    render(<Probe />);
    await screen.findByText("Результат: кровь");

    await submitQuery("сердце");
    await screen.findByText("Результат: сердце");

    act(() => nav.back());

    await waitFor(() => expect(nav.read("q")).toBe("кровь"));
    expect(screen.getByLabelText("Поисковый запрос")).toHaveValue("кровь");
    expect(await screen.findByText("Результат: кровь")).toBeInTheDocument();
    expect(screen.queryByText("Результат: сердце")).not.toBeInTheDocument();
  });

  it("старый медленный ответ не перебивает новый запрос (B-190)", async () => {
    const pending: Array<{ query: string; resolve: (value: unknown) => void }> = [];
    api.search.mockImplementation(
      (query: string) => new Promise((resolve) => pending.push({ query, resolve }))
    );

    nav.reset("q=" + encodeURIComponent("кровь"));
    render(<Probe />);
    await waitFor(() => expect(pending.map((item) => item.query)).toContain("кровь"));

    await submitQuery("сердце");
    await waitFor(() => expect(pending.map((item) => item.query)).toContain("сердце"));

    // новый ответ приходит первым, старый — вторым
    await act(async () => {
      pending.find((item) => item.query === "сердце")?.resolve(okResult("сердце"));
    });
    await screen.findByText("Результат: сердце");
    await act(async () => {
      pending.find((item) => item.query === "кровь")?.resolve(okResult("кровь"));
    });
    expect(await screen.findByText("Результат: сердце")).toBeInTheDocument();
    expect(screen.queryByText("Результат: кровь")).not.toBeInTheDocument();
  });

  it("предмет и тип фильтра попадают в ссылку (B-215 на /search)", async () => {
    nav.reset("q=" + encodeURIComponent("кровь"));
    render(<Probe />);
    await screen.findByText("Результат: кровь");

    fireEvent.change(screen.getByLabelText("Фильтр по предмету"), { target: { value: "histology" } });

    await waitFor(() => expect(nav.read("subject_slug")).toBe("histology"));
    expect(nav.read("q")).toBe("кровь");
    expect(api.search).toHaveBeenLastCalledWith(
      "кровь",
      expect.objectContaining({ subject_slug: "histology" })
    );
    expect(screen.getByTestId("subject")).toHaveTextContent("histology");
  });

  it("сбой API не оставляет страницу в вечном loading (B-142)", async () => {
    api.search.mockRejectedValue(
      Object.assign(new Error("Поиск временно недоступен"), { code: "NETWORK" })
    );
    nav.reset("q=" + encodeURIComponent("кровь"));
    render(<Probe />);

    await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));
    expect(await screen.findByText("Поиск временно недоступен")).toBeInTheDocument();
    // контейнер результатов существует, даже когда API упал
    expect(screen.getByRole("list")).toBeInTheDocument();
  });
});

describe("buildSearchUrl / readSearchParams", () => {
  it("собирает ссылку с фильтрами и без лишних параметров", () => {
    expect(buildSearchUrl("кровь")).toBe("/search?q=%D0%BA%D1%80%D0%BE%D0%B2%D1%8C");
    expect(buildSearchUrl("  ", "lectures")).toBe("/search?type=lectures");
    expect(buildSearchUrl("почка", "", "histology")).toBe(
      "/search?q=%D0%BF%D0%BE%D1%87%D0%BA%D0%B0&subject_slug=histology"
    );
  });

  it("читает q/type/subject_slug и понимает старые алиасы типов", () => {
    expect(readSearchParams(new URLSearchParams("q=кровь&type=question&subject_slug=histology"))).toEqual({
      query: "кровь",
      type: "questions",
      subject: "histology",
    });
    expect(readSearchParams(new URLSearchParams(""))).toEqual({ query: "", type: "", subject: "" });
    expect(readSearchParams(null)).toEqual({ query: "", type: "", subject: "" });
  });
});
