import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PracticeFilters } from "../PracticeFilters";
import type { SubjectOption } from "../model";

/**
 * B-213: «Все предметы 7 193» не сходилось с суммой по предметам (7 180).
 * Разница — вопросы без привязки к предмету; фильтр обязан это объяснять,
 * иначе числа выглядят ошибкой.
 */
const subjects: SubjectOption[] = [
  { id: "s1", slug: "biology", label: "Биология" },
  { id: "s2", slug: "chemistry", label: "Химия" },
];

function renderFilters(overrides: { allQuestionsTotal: number | null; subjectTotal: number }) {
  render(
    <PracticeFilters
      subjects={subjects}
      subjectsLoading={false}
      subjectId=""
      subjectSlug=""
      subjectCounts={{ s1: 3290, s2: 3890 }}
      allQuestionsTotal={overrides.allQuestionsTotal}
      subjectTotal={overrides.subjectTotal}
      kind=""
      query=""
      hasFilters={false}
      activeSubjectLabel="Все предметы"
      activeKind={{ value: "", label: "Все" }}
      debouncedQuery=""
      onSelectSubject={vi.fn()}
      onKind={vi.fn()}
      onQuery={vi.fn()}
      onReset={vi.fn()}
    />,
  );
}

describe("PracticeFilters: вопросы без предмета (B-213)", () => {
  it("объясняет, почему сумма по предметам меньше общего числа", () => {
    renderFilters({ allQuestionsTotal: 7193, subjectTotal: 7180 });
    expect(screen.getByText(/13 вопросов без привязки к предмету/)).toBeInTheDocument();
  });

  it("молчит, когда числа сходятся", () => {
    renderFilters({ allQuestionsTotal: 7180, subjectTotal: 7180 });
    expect(screen.queryByText(/без привязки к предмету/)).toBeNull();
  });

  it("молчит, пока общее число неизвестно", () => {
    renderFilters({ allQuestionsTotal: null, subjectTotal: 7180 });
    expect(screen.queryByText(/без привязки к предмету/)).toBeNull();
  });
});
