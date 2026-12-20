import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SubjectCard } from "@/components/subjects/catalog/CatalogCards";
import { fillStateLabel, mapPlanPositions, subjectHref } from "@/components/subjects/catalog/model";

/**
 * CURR-API-UI: карточка позиции учебного плана. Пустая позиция — полноценная
 * карточка со статусом «Материалы не добавлены» и ссылкой на страницу предмета.
 */
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const basePosition = {
  id: "p1",
  subjectId: "sub-1",
  name: "Акушерство и гинекология",
  courseNumber: 4,
  semester: 7,
  specialtySlug: "mbh",
  stream: null,
  credits: 3,
  hoursTotal: 108,
  controlType: "Экзамен",
  fillState: "empty",
  subjectSlug: null,
};

describe("CURR-API-UI: карточка позиции плана", () => {
  it("пустая позиция: статус, часы/з.е., ссылка на предмет остаётся", () => {
    const [item] = mapPlanPositions([{ ...basePosition }]);
    render(<SubjectCard item={item} examWindows={{}} openTutor={() => {}} />);

    expect(screen.getByText("Материалы не добавлены")).toBeTruthy();
    expect(screen.getByText(/108 ч \/ 3 з\.е\./)).toBeTruthy();
    expect(screen.getByText("Экзамен")).toBeTruthy();
    const links = screen.getAllByRole("link");
    expect(links.length).toBeGreaterThan(0);
    expect(links.some((link) => link.getAttribute("href") === "/subjects/sub-1")).toBe(true);
    expect(links.some((link) => link.getAttribute("href") === "/tutor")).toBe(true);
    expect(screen.queryByText("часы не указаны")).toBeNull();
  });

  it("частично заполненная и заполненная позиции показывают свой статус", () => {
    const [partial] = mapPlanPositions([{ ...basePosition, fillState: "partial" }]);
    const { unmount } = render(<SubjectCard item={partial} examWindows={{}} openTutor={() => {}} />);
    expect(screen.getByText("Заполнен частично")).toBeTruthy();
    unmount();

    const [full] = mapPlanPositions([{ ...basePosition, fillState: "full" }]);
    render(<SubjectCard item={full} examWindows={{}} openTutor={() => {}} />);
    expect(screen.getByText("Заполнен")).toBeTruthy();
    expect(screen.queryByText("Заполнен частично")).toBeNull();
  });

  it("позиция без контейнера ведёт на адрес позиции плана", () => {
    const [item] = mapPlanPositions([{ ...basePosition, id: "p2", subjectId: null, fillState: "empty" }]);
    expect(subjectHref(item)).toBe("/subjects/plan/p2");
    render(<SubjectCard item={item} examWindows={{}} openTutor={() => {}} />);
    const links = screen.getAllByRole("link");
    expect(links.some((link) => link.getAttribute("href") === "/subjects/plan/p2")).toBe(true);
  });

  it("подписи статусов наполнения", () => {
    expect(fillStateLabel("empty")).toBe("Материалы не добавлены");
    expect(fillStateLabel("partial")).toBe("Заполнен частично");
    expect(fillStateLabel("full")).toBe("Заполнен");
    expect(fillStateLabel(undefined)).toBeNull();
  });

  it("позиции плана не склеиваются по названию", () => {
    const items = mapPlanPositions([
      { ...basePosition, id: "p1", subjectId: "s1", semester: 3, name: "Биохимия" },
      { ...basePosition, id: "p2", subjectId: "s2", semester: 4, name: "Биохимия" },
    ]);
    expect(items).toHaveLength(2);
    expect(items.map((s) => s.plan_id)).toEqual(["p1", "p2"]);
  });
});
