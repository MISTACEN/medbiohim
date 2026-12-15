import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SearchResults } from "@/components/search/SearchResults";
import type { SearchHit } from "@/lib/features-api";
import type { SearchState } from "@/components/search/useSearchPage";

/**
 * Preview выбранного результата (OS-02, Том VII): справа от списка на широком
 * экране — панель с полным фрагментом и ответом; наведение на карточку
 * переключает предпросмотр, клик по ссылке по-прежнему ведёт куда надо.
 */
function hit(partial: Partial<SearchHit>): SearchHit {
  return {
    id: "q-1",
    title: "Кровь. Функции крови",
    snippet: "Кровь — жидкая соединительная ткань…",
    subject: "Физиология",
    subject_slug: "fiziologiya",
    topic: "Кровь",
    type: "question",
    type_label: "Вопрос",
    score: 1,
    has_answer: true,
    answer: "Транспортная, защитная, гомеостатическая",
    href: "/practice?question=q-1",
    ...partial,
  };
}

function pageWith(items: SearchHit[]): SearchState {
  return {
    items,
    lectureHits: [],
    partial: null,
    error: null,
    examples: [],
    applyExample: () => {},
    retrySearch: () => {},
  } as unknown as SearchState;
}

describe("SearchResults — предпросмотр", () => {
  it("до наведения показывает подсказку, а после — фрагмент, ответ и ссылку", () => {
    render(<SearchResults page={pageWith([hit({}), hit({ id: "q-2", title: "Гемостаз", snippet: "Свёртывание" })])} />);
    expect(screen.getByTestId("search-preview").textContent).toContain("Наведите на результат");
    fireEvent.mouseEnter(screen.getAllByRole("listitem")[0]);
    const preview = screen.getByTestId("search-preview");
    expect(preview.textContent).toContain("Кровь. Функции крови");
    expect(preview.textContent).toContain("жидкая соединительная ткань");
    expect(preview.textContent).toContain("Транспортная, защитная");
    expect(preview.textContent).toContain("Ответ");
    expect(preview.querySelector("a")?.getAttribute("href")).toBe("/practice?question=q-1");
  });

  it("наведение на вторую карточку переключает предпросмотр", () => {
    render(<SearchResults page={pageWith([hit({}), hit({ id: "q-2", title: "Гемостаз", snippet: "Свёртывание крови" })])} />);
    const cards = screen.getAllByRole("listitem");
    fireEvent.mouseEnter(cards[1]);
    const preview = screen.getByTestId("search-preview");
    expect(preview.textContent).toContain("Гемостаз");
    expect(preview.textContent).toContain("Свёртывание крови");
    expect(preview.textContent).not.toContain("жидкая соединительная ткань");
  });

  it("без результатов панели нет", () => {
    render(<SearchResults page={pageWith([])} />);
    expect(screen.queryByTestId("search-preview")).toBeNull();
  });

  it("новая выдача сбрасывает предпросмотр на подсказку", () => {
    const { rerender } = render(<SearchResults page={pageWith([hit({})])} />);
    fireEvent.mouseEnter(screen.getAllByRole("listitem")[0]);
    expect(screen.getByTestId("search-preview").textContent).toContain("жидкая соединительная ткань");
    rerender(<SearchResults page={pageWith([hit({ id: "q-3", title: "Сердце", snippet: "Цикл работы сердца" })])} />);
    expect(screen.getByTestId("search-preview").textContent).toContain("Наведите на результат");
  });
});
