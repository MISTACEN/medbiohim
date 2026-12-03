import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { LecturesTab } from "@/components/subjects/LecturesTab";

/**
 * Список лекций: длинный текст не должен попадать в DOM карточки целиком,
 * повторяющиеся кнопки — иметь внятные имена, а лоадер — говорить о лекции
 * (B-139, B-208, B-211).
 */

vi.mock("@/components/lectures/LectureView", () => ({
  LectureView: ({ lecture }: { lecture: { title?: string } }) => (
    <div data-testid="lecture-view">{lecture.title}</div>
  ),
}));

const FULL_TEXT = "Морфология клетки и тканей: органеллы, ядро, цикл. ".repeat(200); // ≈ 10 000 символов

const lectures = [
  { id: "hist-01", title: "Цитология и органеллы", summary: FULL_TEXT },
  { id: "hist-02", title: "Эмбриология", summary: "Короткая тема" },
];

function renderTab(over: Record<string, any> = {}) {
  const onOpenLecture = over.onOpenLecture ?? vi.fn();
  const utils = render(
    <LecturesTab
      activeLecture={null}
      lectureLoading={false}
      lectureError=""
      subjectLectures={lectures}
      orderedLectures={lectures}
      planLectureWeeks={new Map([["hist-01", 2]])}
      onOpenLecture={onOpenLecture}
      onCloseLecture={vi.fn()}
      {...over}
    />,
  );
  return { ...utils, onOpenLecture };
}

describe("LecturesTab · список лекций", () => {
  it("в карточке только превью, полный текст в DOM не рендерится", () => {
    renderTab();
    const preview = screen.getByText(/Морфология клетки и тканей/);
    expect(preview.textContent!.length).toBeLessThanOrEqual(200);
    expect(document.body.textContent!.includes(FULL_TEXT)).toBe(false);
  });

  it("у каждой кнопки-лекции имя содержит название", () => {
    renderTab();
    expect(screen.getByRole("button", { name: "Открыть лекцию «Цитология и органеллы»" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Открыть лекцию «Эмбриология»" })).toBeInTheDocument();
  });

  it("клик по лекции передаёт её id", () => {
    const { onOpenLecture } = renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Открыть лекцию «Цитология и органеллы»" }));
    expect(onOpenLecture).toHaveBeenCalledWith("hist-01");
  });

  it("пока лекция грузится, показан лекционный лоадер и нет лоадера материала", () => {
    renderTab({ lectureLoading: true });
    expect(screen.getByRole("status")).toHaveTextContent("Открываю лекцию…");
    expect(screen.queryByText("Открываю материал…")).toBeNull();
  });

  it("ошибка открытия остаётся видимой и объясняет причину", () => {
    renderTab({ lectureError: "Раздел «Лекции» закрыт для вашей учётной записи." });
    expect(screen.getByRole("alert")).toHaveTextContent("Раздел «Лекции» закрыт");
  });

  it("открытая лекция заменяет список читалкой", () => {
    renderTab({ activeLecture: { id: "hist-01", title: "Цитология и органеллы" } });
    expect(screen.getByTestId("lecture-view")).toHaveTextContent("Цитология и органеллы");
  });
});
