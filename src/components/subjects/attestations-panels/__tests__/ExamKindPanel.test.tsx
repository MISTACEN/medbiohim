import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * Панель «Экзамен / Билеты»: режим выбирает существующий компонент и не делает
 * собственных запросов. Дети замоканы — здесь проверяется только развилка.
 */

vi.mock("@/components/subjects/ExamQuestionsPanel", () => ({
  default: ({ subjectSlug }: { subjectSlug: string }) => (
    <div data-testid="exam-questions">{subjectSlug}</div>
  ),
}));

vi.mock("@/components/subjects/TicketGenerator", () => ({
  default: ({ slug }: { slug: string }) => <div data-testid="ticket-generator">{slug}</div>,
}));

import ExamKindPanel from "../ExamKindPanel";

describe("ExamKindPanel", () => {
  it("в режиме exam показывает вопросы к экзамену и отличает их от коллоквиума", () => {
    render(<ExamKindPanel subjectSlug="physiology" mode="exam" />);

    expect(screen.getByText(/вопросы к экзамену, а не коллоквиум/i)).toBeInTheDocument();
    expect(screen.getByTestId("exam-questions")).toHaveTextContent("physiology");
    expect(screen.queryByTestId("ticket-generator")).not.toBeInTheDocument();
  });

  it("в режиме tickets показывает существующий генератор билетов", () => {
    render(<ExamKindPanel subjectSlug="physiology" mode="tickets" />);

    expect(screen.getByTestId("ticket-generator")).toHaveTextContent("physiology");
    expect(screen.queryByTestId("exam-questions")).not.toBeInTheDocument();
    expect(screen.getByText(/Генератор экзаменационных билетов/)).toBeInTheDocument();
  });
});
