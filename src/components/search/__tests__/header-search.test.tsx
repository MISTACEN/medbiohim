import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * B-142: поле «Поиск по платформе…» в шапке не давало ни результатов, ни
 * контейнера результатов в DOM. Теперь при вводе сразу раскрывается список
 * подсказок, а Enter ведёт на /search, где выдачу считает useSearchPage.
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

vi.mock("@/components/theme/ThemeProvider", () => ({
  useTheme: () => ({
    theme: "classic-light",
    meta: { id: "classic-light", family: "classic", dark: false },
    setTheme: vi.fn(),
    toggleClassicMode: vi.fn(),
  }),
}));

vi.mock("@/lib/features-api", () => ({
  globalSearch: api.search,
  suggestSearch: api.suggest,
}));

vi.mock("@/lib/api", () => ({
  listSubjectsCatalog: async () => ({ ok: true, data: { items: [] } }),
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

import { HeaderSearch } from "@/components/search/HeaderSearch";
import { SearchForm } from "@/components/search/SearchForm";
import { SearchResults } from "@/components/search/SearchResults";
import { useSearchPage } from "@/components/search/useSearchPage";
import { nav } from "./nav-store";

function hit(query: string) {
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

/** Имитация страницы /search: тот же хук и те же компоненты выдачи. */
function SearchPageLike() {
  const page = useSearchPage();
  return (
    <div>
      <span data-testid="page-q">{page.q}</span>
      <SearchForm page={page} />
      {page.searched && !page.loading && <SearchResults page={page} />}
    </div>
  );
}

function headerInput() {
  return screen.getByLabelText("Поиск по платформе") as HTMLInputElement;
}

describe("HeaderSearch (B-142)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    nav.reset("");
    api.search.mockImplementation(async (query: string) => okResult(query));
    api.suggest.mockResolvedValue({
      ok: true,
      data: {
        items: [
          {
            id: "1",
            type: "preparation",
            type_label: "Микропрепарат",
            title: "Кровь: мазок",
            subject: "",
            hint: "гистология",
            href: "/atlas/krov",
            count: 1,
          },
        ],
        hint: "",
        examples: [],
      },
    });
  });

  it("ввод раскрывает контейнер подсказок в DOM", async () => {
    render(<HeaderSearch />);
    fireEvent.change(headerInput(), { target: { value: "кровь" } });

    expect(
      await screen.findByRole("listbox", { name: "Подсказки поиска в шапке" })
    ).toBeInTheDocument();
    expect(await screen.findByText("Кровь: мазок")).toBeInTheDocument();
  });

  it("Enter из шапки ведёт на /search и показывает выдачу", async () => {
    render(
      <>
        <HeaderSearch />
        <SearchPageLike />
      </>
    );

    const input = headerInput();
    fireEvent.change(input, { target: { value: "кровь" } });
    await screen.findByText("Кровь: мазок");

    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(nav.read("q")).toBe("кровь"));
    expect(await screen.findByText("Результат: кровь")).toBeInTheDocument();
    expect(screen.getByTestId("page-q")).toHaveTextContent("кровь");
  });

  it("выбор подсказки клавиатурой открывает её карточку", async () => {
    render(<HeaderSearch />);
    const input = headerInput();
    fireEvent.change(input, { target: { value: "кровь" } });
    await screen.findByText("Кровь: мазок");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(nav.push).toHaveBeenLastCalledWith('/atlas/krov'));
  });

  it('aria-controls отсутствует при закрытой панели и присутствует при открытой', async () => {
    render(<HeaderSearch />);
    const input = headerInput();
    
    // Закрыто
    expect(input).not.toHaveAttribute('aria-controls');

    // Открыто
    fireEvent.change(input, { target: { value: 'кровь' } });
    await screen.findByRole('listbox', { name: 'Подсказки поиска в шапке' });
    expect(input).toHaveAttribute('aria-controls', 'header-search-suggestions');

    // Снова закрыто
    fireEvent.keyDown(input, { key: 'Escape' });
    await waitFor(() => {
        expect(input).not.toHaveAttribute('aria-controls');
    });
  });
});
