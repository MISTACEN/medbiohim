/**
 * Три уровня уверенности (Том II, п.4.1): строка под шапкой тренировки.
 * Проверяем поведение, а не подстроки: чип появляется только когда есть
 * решённые вопросы, и показывает ровно то, что вернул сервер.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

const listTopicConfidence = vi.fn();
const listTopicPractice = vi.fn();
const answerPracticeQuestion = vi.fn();

vi.mock("@/lib/api/content", () => ({
  listTopicConfidence: (...args: any[]) => listTopicConfidence(...args),
  listTopicPractice: (...args: any[]) => listTopicPractice(...args),
  answerPracticeQuestion: (...args: any[]) => answerPracticeQuestion(...args),
}));

import TopicPractice from "@/components/questions/TopicPractice";

const question = {
  id: "e0508ee2-e7c1-418d-aa5d-77626c51da73",
  type: "mcq",
  text: "Что такое дендрит?",
  options: [
    { index: 0, label: "Комплекс Гольджи" },
    { index: 1, label: "ЭПС" },
    { index: 3, label: "Дендриты фоторецепторных палочковых нейронов" },
  ],
};

function withPractice(items: any[]) {
  listTopicPractice.mockResolvedValue({ ok: true, data: { items, has_more: false, total: items.length } });
}

describe("уровни уверенности в тренировке", () => {
  it("показывает три ступени, когда есть решённые вопросы", async () => {
    withPractice([question]);
    listTopicConfidence.mockResolvedValue({
      ok: true,
      data: { recognition: 2, reproduction: 1, application: 1, solved: 4, total: 6 },
    });
    render(<TopicPractice topicId="b1000001-0000-4000-8000-000000000011" subjectId="977d78ca-7a58-4b0a-9e93-29d8e03f6946" topicTitle="Нервная ткань" onClose={() => {}} />);
    const chip = await screen.findByTestId("confidence-levels");
    expect(chip.textContent).toContain("узнавание 2");
    expect(chip.textContent).toContain("воспроизведение 1");
    expect(chip.textContent).toContain("применение 1");
    expect(chip.textContent).toContain("из 4 решённых");
  });

  it("молчит, когда решённых нет — пустая строка не нужна", async () => {
    withPractice([question]);
    listTopicConfidence.mockResolvedValue({
      ok: true,
      data: { recognition: 0, reproduction: 0, application: 0, solved: 0, total: 6 },
    });
    render(<TopicPractice topicId="b1000001-0000-4000-8000-000000000011" subjectId="977d78ca-7a58-4b0a-9e93-29d8e03f6946" topicTitle="Нервная ткань" onClose={() => {}} />);
    await waitFor(() => expect(listTopicConfidence).toHaveBeenCalled());
    expect(screen.queryByTestId("confidence-levels")).toBeNull();
  });
});
