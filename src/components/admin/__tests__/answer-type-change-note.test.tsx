import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/** У-791: причина правки из редактора типа уходит на сервер как change_note. */
const adminUpdateBankQuestion = vi.fn();
vi.mock("@/lib/api", () => ({
  adminUpdateBankQuestion: (...args: unknown[]) => adminUpdateBankQuestion(...args),
}));

import AnswerTypeEditor from "@/components/admin/AnswerTypeEditor";

describe("AnswerTypeEditor: причина правки", () => {
  it("передаёт change_note в теле запроса, но только заполненной", async () => {
    adminUpdateBankQuestion.mockReset();
    adminUpdateBankQuestion.mockResolvedValue({ ok: true, data: { question: {} } });
    const question = { id: "q-1", text: "Кровь — ткань?", type: "short_answer", answer: "соединительная", options: [] };
    const { unmount } = render(<AnswerTypeEditor question={question} />);
    fireEvent.change(screen.getByTestId("change-note"), { target: { value: "опечатка в эталоне" } });
    fireEvent.click(screen.getByTestId("save-answer-type"));
    await waitFor(() => expect(adminUpdateBankQuestion).toHaveBeenCalled());
    expect(adminUpdateBankQuestion.mock.calls[0][1].change_note).toBe("опечатка в эталоне");
    unmount();

    adminUpdateBankQuestion.mockClear();
    render(<AnswerTypeEditor question={question} />);
    fireEvent.click(screen.getByTestId("save-answer-type"));
    await waitFor(() => expect(adminUpdateBankQuestion).toHaveBeenCalled());
    expect("change_note" in adminUpdateBankQuestion.mock.calls[0][1]).toBe(false);
  });
});
