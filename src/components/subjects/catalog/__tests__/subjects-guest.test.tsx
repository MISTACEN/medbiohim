import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import SubjectsPage from "@/app/subjects/page";

/**
 * Гость без сессии: /api/v1/subjects отвечает 401. До правки страница
 * показывала «Ничего не найдено» — тупик вместо приглашения войти.
 */
const state = {
  course: "",
  setCourse: () => {},
  semester: "",
  setSemester: () => {},
  q: "",
  setQ: () => {},
  examWindows: {},
  items: [],
  tools: [],
  note: null as string | null,
  needsAuth: true,
  filtered: [],
  grouped: [],
  sems: [1],
  loading: false,
  openTutor: () => {},
};

vi.mock("@/components/subjects/catalog/useCatalogPage", () => ({
  useCatalogPage: () => state,
}));
vi.mock("@/components/subjects/catalog/CatalogFilters", () => ({ CatalogFilters: () => null }));
vi.mock("@/components/subjects/catalog/CatalogCards", () => ({
  CatalogToolGrid: () => null,
  SubjectCard: () => null,
}));

describe("каталог предметов для гостя", () => {
  it("предлагает войти вместо «Ничего не найдено»", () => {
    state.needsAuth = true;
    render(<SubjectsPage />);
    expect(screen.getByText("Каталог виден после входа")).toBeTruthy();
    const link = screen.getByRole("link", { name: /Войти и открыть каталог/i });
    expect(link.getAttribute("href")).toBe("/login?next=%2Fsubjects");
    expect(screen.queryByText(/Ничего не найдено/)).toBeNull();
  });

  it("после входа пустой каталог снова показывает «Ничего не найдено»", () => {
    state.needsAuth = false;
    render(<SubjectsPage />);
    expect(screen.getByText(/Ничего не найдено/)).toBeTruthy();
    expect(screen.getByText(/в учебном плане пока нет дисциплин/)).toBeTruthy();
    expect(screen.queryByText(/недоступны/)).toBeNull();
    expect(screen.queryByText("Каталог виден после входа")).toBeNull();
  });
});
