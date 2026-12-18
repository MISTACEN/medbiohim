import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { focusableWithin } from "@/components/ui/dialogA11y";
import { LessonDrawer } from "../LessonDrawer";
import type { ScheduleController } from "../useSchedulePage";

/**
 * pack-19: панель занятия — модальный диалог.
 *
 * До фикса разметка была обычным `div`: скринридер не объявлял окно, Escape
 * ничего не делал, фокус оставался на странице под затемнением, а поля формы
 * ДЗ читались как «поле ввода» без названия.
 */

const LESSON = {
  id: "lesson-1",
  type: "lecture",
  subject_id: "subj-1",
  subject_name: "Гистология",
  date: "2026-12-19",
  start_time: "09:00:00",
  end_time: "10:30:00",
};

function makeSchedule(overrides: Record<string, unknown> = {}) {
  const setSelected = vi.fn();
  const schedule = {
    selected: LESSON,
    setSelected,
    canCreateHomework: true,
    addHomeworkOpen: true,
    setAddHomeworkOpen: vi.fn(),
    addHomeworkTitle: "",
    setAddHomeworkTitle: vi.fn(),
    addHomeworkDescription: "",
    setAddHomeworkDescription: vi.fn(),
    addHomeworkFiles: [],
    setAddHomeworkFiles: vi.fn(),
    smartPasteOpen: true,
    setSmartPasteOpen: vi.fn(),
    smartPasteText: "",
    setSmartPasteText: vi.fn(),
    smartPasteBusy: false,
    smartPasteNote: "",
    applySmartPaste: vi.fn(),
    addHomeworkForSelected: vi.fn(),
    homeworkBusy: null,
    selectedHomeworks: [],
    homeworkStatus: () => "active",
    toggleHomework: vi.fn(),
    homeworkOpenId: null,
    setHomeworkOpenId: vi.fn(),
    homeworkAnswer: "",
    setHomeworkAnswer: vi.fn(),
    submitSelectedHomework: vi.fn(),
    lessonLoading: false,
    lesson: null,
    lessonWeeks: [],
    setAttendance: vi.fn(),
    attendanceBusy: false,
    ...overrides,
  } as unknown as ScheduleController;
  return { schedule, setSelected };
}

/** Кнопка-триггер рядом с панелью: она открывает окно и получает фокус обратно. */
function Harness({ onClose }: { onClose: (value: null) => void }) {
  const [selected, setSelected] = useState<typeof LESSON | null>(null);
  const { schedule } = makeSchedule({
    selected,
    setSelected: (value: null) => {
      onClose(value);
      setSelected(value);
    },
  });
  return (
    <>
      <button type="button" onClick={() => setSelected(LESSON)}>
        Открыть занятие
      </button>
      <LessonDrawer schedule={schedule} />
    </>
  );
}

describe("LessonDrawer: доступность модальной панели занятия (pack-19)", () => {
  it("панель — диалог с именем из заголовка, подложка не читается как контент", () => {
    const { schedule, setSelected } = makeSchedule();
    render(<LessonDrawer schedule={schedule} />);

    const dialog = screen.getByRole("dialog", { name: "Гистология" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute("tabindex", "-1");
    const heading = screen.getByRole("heading", { level: 2, name: "Гистология" });
    expect(dialog).toHaveAttribute("aria-labelledby", heading.id);
    expect(heading.id).not.toBe("");

    const overlay = dialog.parentElement as HTMLElement;
    expect(overlay).toHaveAttribute("role", "presentation");

    // Клик внутри панели не закрывает её, клик по подложке — закрывает.
    fireEvent.click(dialog);
    expect(setSelected).not.toHaveBeenCalled();
    fireEvent.click(overlay);
    expect(setSelected).toHaveBeenCalledWith(null);
  });

  it("Escape закрывает панель", () => {
    const { schedule, setSelected } = makeSchedule();
    render(<LessonDrawer schedule={schedule} />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(setSelected).toHaveBeenCalledTimes(1);
    expect(setSelected).toHaveBeenCalledWith(null);
  });

  it("поля формы ДЗ имеют доступные имена", () => {
    const { schedule } = makeSchedule();
    render(<LessonDrawer schedule={schedule} />);
    const dialog = screen.getByRole("dialog", { name: "Гистология" });

    expect(dialog).toContainElement(screen.getByRole("textbox", { name: "Название задания" }));
    expect(dialog).toContainElement(screen.getByRole("textbox", { name: "Описание и страницы" }));
    expect(dialog).toContainElement(screen.getByRole("textbox", { name: "Текст из чата группы" }));
  });

  it("фокус при открытии внутри панели, Tab и Shift+Tab не выходят наружу", () => {
    const { schedule } = makeSchedule();
    render(<LessonDrawer schedule={schedule} />);
    const dialog = screen.getByRole("dialog", { name: "Гистология" });
    const items = focusableWithin(dialog);
    expect(items.length).toBeGreaterThan(1);

    expect(dialog.contains(document.activeElement)).toBe(true);

    const first = items[0];
    const last = items[items.length - 1];

    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(document.activeElement).toBe(first);

    first.focus();
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it("после закрытия фокус возвращается на кнопку, открывшую панель", () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);

    const trigger = screen.getByRole("button", { name: "Открыть занятие" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Гистология" });
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document, { key: "Escape" });

    expect(onClose).toHaveBeenCalledWith(null);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
