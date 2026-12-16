import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

/**
 * У-804: панель «История версий» вопроса — diff правок и откат версии.
 */
const client = vi.hoisted(() => ({
  questionVersions: vi.fn(),
  restoreQuestionVersion: vi.fn(),
}));

vi.mock("@/lib/api/question-versions", () => ({
  questionVersions: (...args: unknown[]) => client.questionVersions(...args),
  restoreQuestionVersion: (...args: unknown[]) => client.restoreQuestionVersion(...args),
}));
vi.mock("@/lib/errors", () => ({ describeApiError: (error: { message?: string } | undefined) => error?.message || "ошибка" }));

import { QuestionVersions } from "@/components/admin/QuestionVersions";

const QUESTION_ID = "11111111-2222-4333-8444-555555555555";

const VERSION_NEW = {
  id: "v-2",
  version_no: 2,
  source: "admin_ui",
  actor_name: "Иван",
  created_at: "2026-12-16T10:00:00.000Z",
  note: "уточнили эталон",
  published: true,
  restorable: true,
  changes: [
    {
      field: "answer",
      label: "Эталон ответа",
      before: "2",
      after: "1",
    },
  ],
};
const VERSION_SAME = {
  id: "v-1",
  version_no: 1,
  source: "admin_ui",
  actor_name: null,
  created_at: "2026-12-15T10:00:00.000Z",
  note: null,
  published: false,
  restorable: true,
  changes: [],
};

beforeEach(() => {
  client.questionVersions.mockReset().mockResolvedValue({ ok: true, data: { items: [VERSION_NEW, VERSION_SAME], total: 2 } });
  client.restoreQuestionVersion.mockReset().mockResolvedValue({ ok: true, data: { rolled_back: true } });
});

describe("QuestionVersions", () => {
  it("история читается по кнопке: версии, причина правки и состояние публикации", async () => {
    render(<QuestionVersions questionId={QUESTION_ID} />);
    expect(client.questionVersions).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("question-versions-toggle"));
    expect(await screen.findByText("№2")).toBeInTheDocument();
    expect(screen.getByText("№1")).toBeInTheDocument();
    expect(client.questionVersions).toHaveBeenCalledWith(QUESTION_ID);
    expect(screen.getByText(/Причина правки: «уточнили эталон»/)).toBeInTheDocument();
    expect(screen.getByTestId("question-version-state-v-2").textContent).toBe("опубликована");
    expect(screen.getByTestId("question-version-state-v-1").textContent).toBe("черновик");
  });

  it("«Что изменилось» раскрывает diff: было → стало", async () => {
    render(<QuestionVersions questionId={QUESTION_ID} />);
    fireEvent.click(screen.getByTestId("question-versions-toggle"));
    fireEvent.click(await screen.findByTestId("question-version-toggle-v-2"));
    const diff = screen.getByTestId("question-diff-answer");
    expect(within(diff).getByText("Эталон ответа")).toBeInTheDocument();
    expect(diff.textContent).toContain("2");
    expect(diff.textContent).toContain("1");
  });

  it("версия без отличий от текущей записи — откатывать нечего, кнопка выключена", async () => {
    render(<QuestionVersions questionId={QUESTION_ID} />);
    fireEvent.click(screen.getByTestId("question-versions-toggle"));
    const button = await screen.findByTestId("question-version-restore-v-1");
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("question-version-restore-v-2") as HTMLButtonElement).disabled).toBe(false);
  });

  it("«Восстановить» спрашивает подтверждение и без него не отправляет запрос", async () => {
    render(<QuestionVersions questionId={QUESTION_ID} />);
    fireEvent.click(screen.getByTestId("question-versions-toggle"));
    fireEvent.click(await screen.findByTestId("question-version-restore-v-2"));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Восстановить версию?")).toBeInTheDocument();
    expect(within(dialog).getByText(/версии №2/)).toBeInTheDocument();
    expect(client.restoreQuestionVersion).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Восстановить" }));
    await waitFor(() => expect(client.restoreQuestionVersion).toHaveBeenCalledWith("v-2"));
  });

  it("после восстановления: сообщение, перечитывание истории и onRestored", async () => {
    const onRestored = vi.fn();
    render(<QuestionVersions questionId={QUESTION_ID} onRestored={onRestored} />);
    fireEvent.click(screen.getByTestId("question-versions-toggle"));
    fireEvent.click(await screen.findByTestId("question-version-restore-v-2"));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Восстановить" }));

    expect(await screen.findByTestId("question-versions-ok")).toHaveProperty("textContent", "Версия №2 восстановлена");
    expect(onRestored).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(client.questionVersions).toHaveBeenCalledTimes(2));
  });

  it("отказ во входе (403) — понятное сообщение вместо пустого списка", async () => {
    client.questionVersions.mockResolvedValue({ ok: false, error: { code: "FORBIDDEN", message: "Недостаточно прав" } });
    render(<QuestionVersions questionId={QUESTION_ID} />);
    fireEvent.click(screen.getByTestId("question-versions-toggle"));
    expect(await screen.findByTestId("question-versions-error")).toHaveProperty(
      "textContent",
      "История версий доступна только администратору.",
    );
  });

  it("снимков ещё нет — показывается diff несохранённых правок формы", async () => {
    client.questionVersions.mockResolvedValue({ ok: true, data: { items: [], total: 0 } });
    const baseline = { type: "mcq", text: "Старая формулировка", answer: "2", options: [], answer_pattern: null, solution_steps: null };
    const pending = { ...baseline, answer: "1" };
    render(<QuestionVersions questionId={QUESTION_ID} baseline={baseline} pending={pending} />);

    expect(screen.getByTestId("question-versions-live").textContent).toContain("Несохранённые правки в форме: 1 поле");
    expect(screen.getByTestId("question-diff-answer").textContent).toContain("1");

    fireEvent.click(screen.getByTestId("question-versions-toggle"));
    expect(await screen.findByTestId("question-versions-empty")).toBeInTheDocument();
  });

  it("смена вопроса сбрасывает раскрытую историю", async () => {
    const { rerender } = render(<QuestionVersions questionId={QUESTION_ID} />);
    fireEvent.click(screen.getByTestId("question-versions-toggle"));
    expect(await screen.findByText("№2")).toBeInTheDocument();
    rerender(<QuestionVersions questionId="22222222-2222-4333-8444-555555555555" />);
    await waitFor(() => expect(screen.queryByText("№2")).not.toBeInTheDocument());
    expect(screen.getByTestId("question-versions-toggle").getAttribute("aria-expanded")).toBe("false");
  });
});
