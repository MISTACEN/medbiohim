import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * B-190: запрос из шапки менял ?q=, но выдача оставалась от первого поиска.
 * B-191: поиск из поля на странице обновлял результаты, но URL оставался старым.
 */

const state = vi.hoisted(() => ({
  params: new URLSearchParams(),
  replace: vi.fn(),
  push: vi.fn(),
  search: vi.fn(async () => ({ ok: true, data: { items: [], total: 0, examples: [] } })),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: state.replace, push: state.push }),
  useSearchParams: () => state.params,
}));

vi.mock("@/lib/features-api", () => ({
  globalSearch: (...args: unknown[]) => state.search(...(args as [])),
  suggestSearch: async () => ({ ok: true, data: { items: [] } }),
}));

vi.mock("@/lib/api", () => ({
  listSubjectsCatalog: async () => ({ ok: false }),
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

import { buildSearchUrl, useSearchPage } from "@/components/search/useSearchPage";

function Probe() {
  const page = useSearchPage();
  return (
    <div>
      <span data-testid="q">{page.q}</span>
      <span data-testid="searched">{String(page.searched)}</span>
      <button type="button" onClick={() => page.applyExample("сердце")}>пример</button>
    </div>
  );
}

describe("useSearchPage", () => {
  beforeEach(() => {
    state.replace.mockClear();
    state.search.mockClear();
    state.params = new URLSearchParams("q=кровь");
  });

  it("новый ?q= перезапускает поиск, а не оставляет прошлую выдачу", async () => {
    const view = render(<Probe />);
    await waitFor(() => expect(state.search).toHaveBeenCalledWith("кровь", expect.anything()));
    state.params = new URLSearchParams("q=сердце");
    view.rerender(<Probe />);
    await waitFor(() => expect(state.search).toHaveBeenCalledWith("сердце", expect.anything()));
    expect(screen.getByTestId("q")).toHaveTextContent("сердце");
  });

  it("поиск на странице обновляет URL, а не только результаты", async () => {
    render(<Probe />);
    await waitFor(() => expect(state.search).toHaveBeenCalledWith("кровь", expect.anything()));
    screen.getByText("пример").click();
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/search?q=%D1%81%D0%B5%D1%80%D0%B4%D1%86%D0%B5", expect.anything()));
  });
});

describe("buildSearchUrl", () => {
  it("собирает ссылку с фильтрами и без лишних параметров", () => {
    expect(buildSearchUrl("кровь")).toBe("/search?q=%D0%BA%D1%80%D0%BE%D0%B2%D1%8C");
    expect(buildSearchUrl("  ", "lecture")).toBe("/search?type=lecture");
    expect(buildSearchUrl("почка", "", "histology")).toBe("/search?q=%D0%BF%D0%BE%D1%87%D0%BA%D0%B0&subject_slug=histology");
  });
});
