import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const listTopicPractice = vi.fn();
const answerPracticeQuestion = vi.fn();

const srsEnsure = vi.fn();

vi.mock("@/lib/features-api", () => ({
  srsEnsure: (...args: unknown[]) => srsEnsure(...args),
  srsSummary: vi.fn(),
  srsDue: vi.fn(),
  srsReview: vi.fn(),
}));

vi.mock("@/lib/api/content", () => ({
  listTopicPractice: (...args: unknown[]) => listTopicPractice(...args),
  answerPracticeQuestion: (...args: unknown[]) => answerPracticeQuestion(...args),
}));

import TopicPractice from "@/components/questions/TopicPractice";

/**
 * Итог тренировки: после серии должно быть не только «верно N из M», но и
 * список промахов с кнопкой, которая уводит в разбор этих вопросов (марафон).
 * Без этого экран итога — цифра без действия.
 */
const questions = [
  {
    id: "q1",
    stem: "На макроциты приходится",
    is_closed: true,
    allow_multiple: false,
    requires_order: false,
    answer_type: "choice",
    has_answer: true,
    options: [
      { key: "A", label: "75% всех эритроцитов", index: 0 },
      { key: "B", label: "12,5 % эритроцитов", index: 1 },
    ],
  },
  {
    id: "q2",
    stem: "Диаметр базофила на мазке крови",
    is_closed: true,
    allow_multiple: false,
    requires_order: false,
    answer_type: "choice",
    has_answer: true,
    options: [
      { key: "A", label: "12-14 мкм", index: 0 },
      { key: "B", label: "11-12 мкм", index: 1 },
    ],
  },
];

beforeEach(() => {
  listTopicPractice.mockReset();
  answerPracticeQuestion.mockReset();
  srsEnsure.mockReset();
  srsEnsure.mockResolvedValue({ ok: true, data: { added: 2, total: 12 } });
  localStorage.clear();
  listTopicPractice.mockResolvedValue({ ok: true, data: { items: questions } });
  answerPracticeQuestion.mockResolvedValue({ ok: true, data: { is_correct: false, correct_indexes: [1] } });
});

async function answerBoth() {
  for (let i = 0; i < questions.length; i += 1) {
    const options = (await screen.findAllByRole("button")).filter((b) => /^A/.test(b.textContent.trim()));
    expect(options.length).toBeGreaterThan(0);
    fireEvent.click(options[0]);
    fireEvent.click(screen.getByRole("button", { name: "Проверить ответ" }));
    // На последнем вопросе кнопки «Следующий» нет — сразу итог.
    await waitFor(() => expect(screen.getByText(/Верно|Неверно|Ответ сохранён|Эталон/)).toBeTruthy());
    const nextBtn = screen.getAllByRole("button").find((b) => /^(Следующий|Дальше|Итоги)/.test(b.textContent.trim()));
    if (nextBtn) fireEvent.click(nextBtn);
  }
}

describe("TopicPractice: итог серии", () => {
  it("показывает список промахов и кнопку разбора", async () => {
    render(<TopicPractice subjectId="s1" topicId="t1" topicTitle="Кровь" onClose={() => {}} />);
    await answerBoth();

    const summary = await screen.findByTestId("practice-summary");
    expect(summary.textContent).toContain("Где ошибся");
    expect(summary.textContent).toContain("На макроциты приходится");
    const drill = await screen.findByTestId("practice-drill-wrong");
    expect(drill.textContent).toContain("Разобрать ошибки (2)");
  });

  it("кнопка разбора переключает сессию на марафон", async () => {
    render(<TopicPractice subjectId="s1" topicId="t1" topicTitle="Кровь" onClose={() => {}} />);
    await answerBoth();

    const drill = await screen.findByTestId("practice-drill-wrong");
    fireEvent.click(drill);

    await waitFor(() => {
      const lastCall = listTopicPractice.mock.calls.at(-1)?.[0];
      expect(lastCall?.mode).toBe("weak");
    });
  });

  it("если ошибок нет — блока с разбором нет", async () => {
    answerPracticeQuestion.mockResolvedValue({ ok: true, data: { is_correct: true, correct_indexes: [0] } });
    render(<TopicPractice subjectId="s1" topicId="t1" topicTitle="Кровь" onClose={() => {}} />);
    await answerBoth();

    await screen.findByTestId("practice-summary");
    expect(screen.queryByTestId("practice-drill-wrong")).toBeNull();
  });
});

describe("TopicPractice: карточки из промахов", () => {
  it("создаёт карточки ровно по вопросам с ошибками", async () => {
    render(<TopicPractice subjectId="s1" topicId="t1" topicTitle="Кровь" onClose={() => {}} />);
    await answerBoth();

    const cards = await screen.findByTestId("practice-cards-from-wrong");
    fireEvent.click(cards);

    await waitFor(() => expect(srsEnsure).toHaveBeenCalled());
    const call = srsEnsure.mock.calls.at(-1);
    expect(call?.[1]).toBe("s1");
    expect(call?.[3]).toEqual(["q1", "q2"]);
    expect(await screen.findByText(/Готово: 2 карточек/)).toBeTruthy();
  });
});
