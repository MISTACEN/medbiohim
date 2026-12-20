import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OpenAnswer } from "@/components/test-prep/OtherAnswers";
import { readDraft, writeDraft } from "@/components/test-prep/answer-draft";
import { questionView } from "@/components/test-prep/view";
import type { PreparationController } from "@/components/test-prep/usePreparation";

/**
 * У-763: поле развёрнутого ответа в PreparationRunner подключено к черновику.
 * Набранный текст переживает перезагрузку, а после успешной проверки черновик
 * стирается — сервер уже хранит ответ.
 */

const openQuestion = {
  id: "q-open",
  text: "Опишите фазы потенциала действия",
  is_closed: false,
  answer_kind: "extended",
  options: [],
};

function Harness({
  initialAnswers = {},
  initiallyChecked = false,
}: {
  initialAnswers?: Record<string, string>;
  initiallyChecked?: boolean;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>(initialAnswers);
  const [checked, setChecked] = useState<Record<string, boolean>>(
    initiallyChecked ? { [openQuestion.id]: true } : {},
  );

  const page = {
    q: openQuestion,
    questions: [openQuestion],
    idx: 0,
    answers,
    checked,
    checking: {},
    grading: {},
    experience: "prepare",
    answer: vi.fn(),
    setAnswers,
  } as unknown as PreparationController;

  const view = questionView({
    q: openQuestion,
    questions: [openQuestion],
    idx: 0,
    answers,
    grading: {},
    checked,
    checking: {},
    experience: "prepare",
  });

  return (
    <>
      <OpenAnswer page={page} view={view} />
      <button
        type="button"
        onClick={() => setChecked({ [openQuestion.id]: true })}
      >
        отметить проверенным
      </button>
    </>
  );
}

describe("черновик ответа в форме развёрнутого ответа", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("восстанавливает сохранённый черновик при открытии вопроса", () => {
    writeDraft(openQuestion.id, { answer: "Деполяризация, реполяризация", savedAt: 1700000000000 });

    render(<Harness />);

    const field = screen.getByPlaceholderText(/Введите свой ответ/) as HTMLTextAreaElement;
    expect(field.value).toBe("Деполяризация, реполяризация");
    expect(screen.getByTestId("answer-draft-status")).toHaveTextContent("Черновик сохранён");
  });

  it("сохраняет введённый текст и стирает черновик при очистке поля", () => {
    render(<Harness />);
    const field = screen.getByPlaceholderText(/Введите свой ответ/);

    fireEvent.change(field, { target: { value: "АТФ синтезируется" } });
    expect(readDraft(openQuestion.id)?.answer).toBe("АТФ синтезируется");
    expect(screen.getByTestId("answer-draft-status")).toHaveTextContent("Черновик сохранён");

    fireEvent.change(field, { target: { value: "   " } });
    expect(readDraft(openQuestion.id)).toBeNull();
    expect(screen.queryByTestId("answer-draft-status")).toBeNull();
  });

  it("очищает черновик после успешной отправки/проверки", () => {
    writeDraft(openQuestion.id, { answer: "Черновик до отправки", savedAt: 1 });
    render(<Harness />);
    expect(screen.getByTestId("answer-draft-status")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "отметить проверенным" }));

    expect(readDraft(openQuestion.id)).toBeNull();
    expect(screen.queryByTestId("answer-draft-status")).toBeNull();
    const field = screen.getByPlaceholderText(/Введите свой ответ/) as HTMLTextAreaElement;
    expect(field.disabled).toBe(true);
  });

  it("не перетирает ответ, который уже есть у вопроса", () => {
    writeDraft(openQuestion.id, { answer: "старый черновик", savedAt: 1 });

    render(<Harness initialAnswers={{ [openQuestion.id]: "ответ с сервера" }} />);

    const field = screen.getByPlaceholderText(/Введите свой ответ/) as HTMLTextAreaElement;
    expect(field.value).toBe("ответ с сервера");
  });

  it("проверенный вопрос не воскрешает старый черновик", () => {
    writeDraft(openQuestion.id, { answer: "старый черновик", savedAt: 2 });

    render(<Harness initialAnswers={{ [openQuestion.id]: "ответ" }} initiallyChecked />);

    const field = screen.getByPlaceholderText(/Введите свой ответ/) as HTMLTextAreaElement;
    expect(field.value).toBe("ответ");
    expect(readDraft(openQuestion.id)).toBeNull();
  });
});
