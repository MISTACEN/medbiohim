import { useMemo, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TestQuestionModal } from "../tests-hub/TestQuestionModal";
import type { QuestionDraft } from "../tests-hub/model";

/**
 * B-224 / У-203: редактор вопроса не закрывается кликом по фону — и говорит
 * об этом подписью с иконкой; фокус при открытии уходит внутрь окна, Tab заперт
 * в окне, после Escape фокус возвращается на кнопку, которая окно открыла.
 */

const DRAFT: QuestionDraft = {
  id: "",
  text: "Какой эпителий выстилает трахею?",
  type: "mcq",
  answer: "1",
  options: [
    { label: "Мерцательный", correct: true },
    { label: "Плоский", correct: false },
  ],
  difficulty: "",
  is_published: false,
  subject_id: "s1",
  module_id: "",
  topic_id: "",
};

function Harness() {
  const [current, setCurrent] = useState<QuestionDraft | null>(null);
  const page = useMemo(
    () => ({
      subjects: [{ id: "s1", name: "Гистология" }],
      modules: [],
      topics: [],
      setDraft: (draft: QuestionDraft | null) => setCurrent(draft),
      patchDraft: vi.fn(),
      setType: vi.fn(),
      addOption: vi.fn(),
      removeOption: vi.fn(),
      updateOption: vi.fn(),
      error: null,
      busy: null,
      save: vi.fn(),
    }),
    [],
  );

  return (
    <>
      <button type="button" onClick={() => setCurrent(DRAFT)}>
        Открыть вопрос
      </button>
      {current && <TestQuestionModal page={page as never} draft={current} />}
    </>
  );
}

function openModal() {
  render(<Harness />);
  const trigger = screen.getByRole("button", { name: "Открыть вопрос" });
  // Браузер фокусирует кнопку при клике — jsdom сам этого не делает.
  trigger.focus();
  fireEvent.click(trigger);
  return { trigger, dialog: screen.getByRole("dialog") };
}

describe("TestQuestionModal: B-224 (У-203)", () => {
  it("подпись с иконкой: «клик по фону окно не закрывает»", () => {
    openModal();
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent(/Клик по фону окно не закрывает/);
    expect(note).toHaveTextContent(/Сохранить/);
    const icon = note.querySelector("svg");
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
  });

  it("клик по фону окно не закрывает", () => {
    const { dialog } = openModal();
    const backdrop = dialog.parentElement as HTMLElement;
    fireEvent.click(backdrop);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("начальный фокус — внутри окна (первый элемент — «Закрыть»)", () => {
    const { dialog } = openModal();
    const closeButton = within(dialog).getByRole("button", { name: "Закрыть" });
    expect(document.activeElement).toBe(closeButton);
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("Tab заперт в окне: с последнего элемента уходит на первый, Shift+Tab — обратно", () => {
    const { dialog } = openModal();
    const first = within(dialog).getByRole("button", { name: "Закрыть" });
    const last = within(dialog).getByRole("button", { name: "Сохранить" });

    last.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(first);

    first.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it("Escape закрывает окно и возвращает фокус на кнопку-триггер", () => {
    const { trigger } = openModal();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("крестик «Закрыть» тоже закрывает окно и возвращает фокус", () => {
    const { trigger, dialog } = openModal();
    fireEvent.click(within(dialog).getByRole("button", { name: "Закрыть" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
