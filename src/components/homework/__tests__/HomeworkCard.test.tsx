import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { HomeworkCard } from "@/components/homework/HomeworkCard";
import type { Homework, Submission } from "@/components/homework/model";
import type { HomeworkDataView } from "@/components/homework/useHomeworkData";

/**
 * B-029: повторная сдача ДЗ без предупреждения. Если студент уже отправлял
 * ответ, карточка показывает именно его, форма закрыта, а новая отправка идёт
 * через «Изменить ответ» и подтверждение.
 */
const item: Homework = {
  id: "hw-1",
  title: "Аудит: домашнее задание",
  description: "Разобрать аудит",
  my_status: "assigned",
  status: "assigned",
};

const submission: Submission = {
  id: "s-1",
  status: "submitted",
  text_answer: "Мой прошлый ответ",
  submitted_at: "2026-11-30T08:37:00Z",
};

function makeHw(patch: Partial<HomeworkDataView> = {}): HomeworkDataView {
  return {
    openId: item.id,
    answer: "",
    setAnswer: vi.fn(),
    attachment: null,
    setAttachment: vi.fn(),
    busyId: null,
    submissions: {},
    submissionsLoading: false,
    submit: vi.fn(),
    toggleDone: vi.fn(),
    openCard: vi.fn(),
    ...patch,
  } as unknown as HomeworkDataView;
}

describe("HomeworkCard: повторная сдача", () => {
  it("показывает отправленный ответ вместо пустой формы", () => {
    render(<HomeworkCard hw={makeHw({ submissions: { [item.id]: [submission] } })} item={item} />);

    expect(screen.getByText("Вы уже сдали это задание")).toBeInTheDocument();
    expect(screen.getByText("Мой прошлый ответ")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Ваш ответ на задание…")).toBeNull();
  });

  it("открывает форму только по кнопке «Изменить ответ»", () => {
    const hw = makeHw({ submissions: { [item.id]: [submission] } });
    render(<HomeworkCard hw={hw} item={item} />);

    fireEvent.click(screen.getByRole("button", { name: "Изменить ответ" }));

    expect(screen.getByPlaceholderText("Ваш ответ на задание…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Сдать заново/ })).toBeInTheDocument();
  });

  it("спрашивает подтверждение и не отправляет без него", () => {
    const hw = makeHw({ submissions: { [item.id]: [submission] }, answer: "Новая версия" });
    render(<HomeworkCard hw={hw} item={item} />);

    fireEvent.click(screen.getByRole("button", { name: "Изменить ответ" }));
    fireEvent.click(screen.getByRole("button", { name: /Сдать заново/ }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Задание уже сдано")).toBeInTheDocument();
    expect(hw.submit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Отправить новую версию" }));
    expect(hw.submit).toHaveBeenCalledTimes(1);
  });

  it("первую сдачу отправляет без подтверждения", () => {
    const hw = makeHw({ answer: "Первый ответ" });
    render(<HomeworkCard hw={hw} item={item} />);

    expect(screen.getByPlaceholderText("Ваш ответ на задание…")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Сдать задание/ }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(hw.submit).toHaveBeenCalledTimes(1);
  });
});
