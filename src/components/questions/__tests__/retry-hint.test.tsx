/**
 * Подсказка «провалил дважды» (Том III → практикум).
 *
 * Проверяем поведение: строка появляется только когда сервер прислал серию 2+,
 * и её текст честно повторяет число. Один провал — случайность, подсказки нет.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const listTopicConfidence = vi.fn();
const listTopicPractice = vi.fn();
const answerPracticeQuestion = vi.fn();

vi.mock("@/lib/api/content", () => ({
  listTopicConfidence: (...args: any[]) => listTopicConfidence(...args),
  listTopicPractice: (...args: any[]) => listTopicPractice(...args),
  answerPracticeQuestion: (...args: any[]) => answerPracticeQuestion(...args),
}));

import TopicPractice from "@/components/questions/TopicPractice";

const base = {
  id: "35a63039-36b0-403c-b320-c98fc0033ceb",
  type: "mcq",
  text: "Стероидные гормоны – это:",
  options: [
    { index: 0, label: "альдостерон" },
    { index: 1, label: "паратирин" },
  ],
};

function withPractice(items: any[]) {
  listTopicPractice.mockResolvedValue({ ok: true, data: { items, has_more: false, total: items.length } });
  listTopicConfidence.mockResolvedValue({ ok: true, data: { recognition: 0, reproduction: 0, application: 0, solved: 0, total: 0 } });
}

const props = {
  topicId: "b1000001-0000-4000-8000-000000000011",
  subjectId: "977d78ca-7a58-4b0a-9e93-29d8e03f6946",
  topicTitle: "Эндокринология",
  onClose: () => {},
};

describe("подсказка о серии провалов", () => {
  it("серия 3 — строка есть и называет число", async () => {
    withPractice([{ ...base, wrong_streak: 3 }]);
    render(<TopicPractice {...props} />);
    const hint = await screen.findByTestId("retry-hint");
    expect(hint.textContent).toContain("3");
  });

  it("серия 2 — строка есть", async () => {
    withPractice([{ ...base, wrong_streak: 2 }]);
    render(<TopicPractice {...props} />);
    expect(await screen.findByTestId("retry-hint")).toBeTruthy();
  });

  it("один провал — подсказки нет", async () => {
    withPractice([{ ...base, wrong_streak: 1 }]);
    render(<TopicPractice {...props} />);
    // Ждём шапку тренировки: она появляется только после загрузки набора.
    await screen.findByText(/Вопрос 1 из/);
    expect(screen.queryByTestId("retry-hint")).toBeNull();
  });

  it("нет поля — подсказки нет", async () => {
    withPractice([base]);
    render(<TopicPractice {...props} />);
    await screen.findByText(/Вопрос 1 из/);
    expect(screen.queryByTestId("retry-hint")).toBeNull();
  });
});
