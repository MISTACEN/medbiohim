import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const getQuestionOfDay = vi.fn();
vi.mock("@/lib/api/content", () => ({ getQuestionOfDay: (...args: unknown[]) => getQuestionOfDay(...args) }));

import { DailyQuestion } from "@/components/home/DailyQuestion";

const mcq = {
  id: "q-1",
  text: "Жидкая соединительная ткань — это…",
  type: "mcq",
  options: [
    { key: "1", label: "Кровь", correct: true },
    { key: "2", label: "Хрящ", correct: false },
  ],
  answer: "1",
  subject: "Гистология",
  topic: "Кровь",
  href: "/tests?view=questions&id=q-1",
};

describe("DailyQuestion — «Вопрос дня» на главной", () => {
  beforeEach(() => {
    getQuestionOfDay.mockReset();
  });

  it("показывает вопрос, даёт выбрать вариант и сверить с эталоном", async () => {
    getQuestionOfDay.mockResolvedValue({ ok: true, data: { item: mcq } });
    render(<DailyQuestion />);
    expect(await screen.findByText("Жидкая соединительная ткань — это…")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Кровь/ }));
    fireEvent.click(screen.getByRole("button", { name: "Показать ответ" }));
    expect(screen.getByText("Ваш выбор верный.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Кровь/ })).toBeDisabled();
  });

  it("если сервер не прислал флаги correct, верный вариант ищется по тексту эталона", async () => {
    getQuestionOfDay.mockResolvedValue({
      ok: true,
      data: {
        item: {
          ...mcq,
          options: [
            { key: "А", label: "подавляет возбуждение центра антагониста" },
            { key: "Б", label: "подавляет биологически малозначимые сигналы" },
          ],
          answer: "подавляет биологически малозначимые сигналы",
        },
      },
    });
    render(<DailyQuestion />);
    fireEvent.click(await screen.findByRole("button", { name: /подавляет биологически/ }));
    fireEvent.click(screen.getByRole("button", { name: "Показать ответ" }));
    expect(screen.getByText("Ваш выбор верный.")).toBeInTheDocument();
  });

  it("открытый вопрос показывает эталон текстом", async () => {
    getQuestionOfDay.mockResolvedValue({
      ok: true,
      data: { item: { ...mcq, type: "open", options: [], answer: "Транспортная, защитная, гомеостатическая" } },
    });
    render(<DailyQuestion />);
    fireEvent.click(await screen.findByRole("button", { name: "Показать ответ" }));
    expect(screen.getByText("Транспортная, защитная, гомеостатическая")).toBeInTheDocument();
  });

  it("без вопроса показывает честное пустое состояние", async () => {
    getQuestionOfDay.mockResolvedValue({ ok: true, data: { item: null } });
    render(<DailyQuestion />);
    await waitFor(() => expect(screen.getByText(/В банке пока нет вопросов с эталоном/)).toBeInTheDocument());
  });
});
