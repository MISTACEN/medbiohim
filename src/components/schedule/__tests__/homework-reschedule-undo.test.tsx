import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HomeworkPlanner } from "../HomeworkPlanner";
import { addDaysYmd } from "../utils";
import type { ScheduleController } from "../useSchedulePage";

/**
 * У-202 / B-197: перенос срока меняет данные всей группы — сначала диалог с
 * датой, после переноса тост на 10 секунд с отменой («Вернуть срок»).
 */

const HW = {
  id: "hw-1",
  title: "Лабораторная 3",
  due_date: "2026-12-18",
  subject_name: "Гистология",
};

function makeSchedule(rescheduleHomework = vi.fn().mockResolvedValue(true)): ScheduleController {
  return {
    loading: false,
    homeworks: [HW],
    filteredHomeworks: [HW],
    hwSearch: "",
    setHwSearch: vi.fn(),
    hwSubject: "",
    setHwSubject: vi.fn(),
    hwSubjects: [],
    hwStatus: "all",
    setHwStatus: vi.fn(),
    homeworkBusy: null,
    homeworkStatus: () => "active",
    homeworkStatusLabel: () => "",
    homeworkEditable: () => true,
    toggleHomework: vi.fn(),
    rescheduleHomework,
    now: { date: "2026-12-17", minutes: 600 },
  } as unknown as ScheduleController;
}

describe("HomeworkPlanner: перенос срока с подтверждением и отменой (У-202)", () => {
  it("без подтверждения запрос не уходит", () => {
    const reschedule = vi.fn().mockResolvedValue(true);
    render(<HomeworkPlanner schedule={makeSchedule(reschedule)} />);

    fireEvent.click(screen.getByRole("button", { name: /На день позже/ }));
    expect(screen.getByRole("group", { name: "Подтверждение переноса срока" })).toBeInTheDocument();
    expect(reschedule).not.toHaveBeenCalled();
  });

  it("после подтверждения показывает тост с отменой, «Вернуть срок» возвращает дату", async () => {
    const reschedule = vi.fn().mockResolvedValue(true);
    render(<HomeworkPlanner schedule={makeSchedule(reschedule)} />);

    fireEvent.click(screen.getByRole("button", { name: /На день позже/ }));
    fireEvent.click(screen.getByRole("button", { name: "Перенести" }));

    await waitFor(() => expect(reschedule).toHaveBeenCalledTimes(1));
    expect(reschedule).toHaveBeenNthCalledWith(1, HW, 1);

    const undoButton = await screen.findByRole("button", { name: "Вернуть срок" });
    const movedTo = addDaysYmd(HW.due_date, 1);
    expect(screen.getByRole("status")).toHaveTextContent("Лабораторная 3");

    fireEvent.click(undoButton);
    await waitFor(() => expect(reschedule).toHaveBeenCalledTimes(2));
    // Отмена идёт от НОВОЙ даты на день назад — то есть возвращает исходный срок.
    expect(reschedule).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ id: HW.id, due_date: movedTo, due_at: movedTo }),
      -1,
    );
    // После отмены тост закрывается.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Вернуть срок" })).toBeNull());
  });

  it("если перенос не удался, тост с отменой не обещает успех", async () => {
    const reschedule = vi.fn().mockResolvedValue(false);
    render(<HomeworkPlanner schedule={makeSchedule(reschedule)} />);

    fireEvent.click(screen.getByRole("button", { name: /На день позже/ }));
    fireEvent.click(screen.getByRole("button", { name: "Перенести" }));

    await waitFor(() => expect(reschedule).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("button", { name: "Вернуть срок" })).toBeNull();
  });
});
