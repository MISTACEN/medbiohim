import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * A11Y-MODALS (волна 11): чужие модалки получили `useDialogA11y` — роль
 * `dialog`/`aria-modal`, закрытие по Escape, Tab-ловушку и возврат фокуса.
 * Здесь проверяем по одной модалке из разных мест: диалог ИИ-репетитора,
 * панель-методичку и окно создания теста.
 */

vi.mock("@/lib/ai-explain-api", () => ({
  aiExplain: vi.fn().mockResolvedValue({ ok: false, error: { message: "not in test" } }),
}));

vi.mock("@/lib/content-api", () => ({
  getPreparationGuide: vi.fn().mockResolvedValue({
    ok: true,
    data: {
      item: {
        key: "g1",
        title: "Препарат",
        section: "Раздел",
        organ: "Орган",
        tissue: "Ткань",
        stain: "Окраска",
        low_magnification: "",
        high_magnification: "",
        steps: [],
        features: [],
        inclusions: [],
        differential: [],
        mistakes: [],
        sources: [],
      },
    },
  }),
}));

vi.mock("@/lib/features-api", () => ({
  srsAddTrainerCard: vi.fn().mockResolvedValue({ ok: true, data: { added: 0 } }),
}));

vi.mock("@/lib/api/teacher", () => ({
  createTeacherTest: vi.fn().mockResolvedValue({ ok: false, error: { message: "not in test" } }),
  teacherSubjects: vi.fn().mockResolvedValue({ ok: true, data: { items: [] } }),
}));

vi.mock("@/lib/api/myQuestions", () => ({
  listMyQuestions: vi.fn().mockResolvedValue({ ok: true, data: { items: [] } }),
}));

import { MistakeTutorButton } from "@/components/tests/MistakeTutorButton";
import { PreparationGuidePanel } from "@/components/trainers/PreparationGuidePanel";
import { CreateTestButton } from "@/components/teacher/CreateTest";

describe("A11Y-MODALS: Escape и role=dialog", () => {
  it("MistakeTutorButton: диалог с ролью, Escape закрывает и возвращает фокус", async () => {
    render(
      <MistakeTutorButton
        questionId="q1"
        question="Вопрос"
        correctAnswer="Ответ"
      />,
    );

    const trigger = screen.getByTestId("mistake-tutor-open");
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog", { name: "Разбор ошибки с ИИ" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it("PreparationGuidePanel: панель-методичка закрывается по Escape", async () => {
    const onClose = vi.fn();
    render(<PreparationGuidePanel guideKey="g1" title="Препарат" onClose={onClose} />);

    const dialog = screen.getByRole("dialog", { name: /Методика поиска/ });
    expect(dialog.getAttribute("aria-modal")).toBe("true");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("CreateTestButton: окно создания теста закрывается по Escape", async () => {
    render(<CreateTestButton />);
    fireEvent.click(screen.getByRole("button", { name: /Создать из банка/ }));

    const dialog = await screen.findByRole("dialog", { name: "Свой тест из личного банка" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
