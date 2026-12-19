import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const suggestQuestionFix = vi.fn();

vi.mock("@/lib/api", () => ({
  reportQuestion: vi.fn(async () => ({ ok: true, data: { submitted: true } })),
  suggestQuestionFix: (...args: unknown[]) => suggestQuestionFix(...args),
}));

import { SuggestFix } from "../SuggestFix";

/**
 * У-773: форма «Предложить исправление» — выбирает поле, (для варианта)
 * номер, текст значения и комментарий, отправляет на POST suggest-fix и
 * показывает понятные состояния: успех, ошибку API, локальную проверку.
 */
describe("SuggestFix — предложить исправление вопроса", () => {
  beforeEach(() => {
    suggestQuestionFix.mockReset();
  });

  it("открывает форму с полями и отправляет field=text + proposed + comment", async () => {
    suggestQuestionFix.mockResolvedValue({ ok: true, data: { submitted: true, id: "fix-1" } });
    render(<SuggestFix questionId="q-1" />);

    fireEvent.click(screen.getByRole("button", { name: /Предложить исправление/i }));
    expect(screen.getByRole("heading", { name: "Предложить исправление" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Правильное значение"), {
      target: { value: "  Уточнённая формулировка  " },
    });
    fireEvent.change(screen.getByLabelText("Комментарий"), {
      target: { value: "  Опечатка в слове  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Отправить" }));

    await waitFor(() => expect(suggestQuestionFix).toHaveBeenCalledTimes(1));
    expect(suggestQuestionFix).toHaveBeenCalledWith("q-1", {
      field: "text",
      proposed: "Уточнённая формулировка",
      comment: "Опечатка в слове",
    });
    expect(await screen.findByText(/Исправление отправлено/)).toBeInTheDocument();
  });

  it("для field=option показывает номер варианта и передаёт optionIndex числом", async () => {
    suggestQuestionFix.mockResolvedValue({ ok: true, data: { submitted: true, id: "fix-2" } });
    render(<SuggestFix questionId="q-1" />);

    fireEvent.click(screen.getByRole("button", { name: /Предложить исправление/i }));
    fireEvent.change(screen.getByLabelText("Что исправить"), { target: { value: "option" } });
    expect(screen.getByLabelText("Номер варианта")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Номер варианта"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Правильное значение"), {
      target: { value: "Аппарат Гольджи" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Отправить" }));

    await waitFor(() => expect(suggestQuestionFix).toHaveBeenCalledTimes(1));
    expect(suggestQuestionFix).toHaveBeenCalledWith("q-1", {
      field: "option",
      optionIndex: 2,
      proposed: "Аппарат Гольджи",
    });
  });

  it("не отправляет option без корректного номера — показывает локальную ошибку", async () => {
    render(<SuggestFix questionId="q-1" />);

    fireEvent.click(screen.getByRole("button", { name: /Предложить исправление/i }));
    fireEvent.change(screen.getByLabelText("Что исправить"), { target: { value: "option" } });
    fireEvent.change(screen.getByLabelText("Правильное значение"), {
      target: { value: "Новый вариант" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Отправить" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/номер варианта/i);
    expect(suggestQuestionFix).not.toHaveBeenCalled();
  });

  it("кнопка «Отправить» неактивна, пока значение пустое", () => {
    render(<SuggestFix questionId="q-1" />);
    fireEvent.click(screen.getByRole("button", { name: /Предложить исправление/i }));
    expect(screen.getByRole("button", { name: "Отправить" })).toBeDisabled();
  });

  it("ошибка API показывается текстом, форма остаётся открытой", async () => {
    suggestQuestionFix.mockResolvedValue({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "proposed обязателен" },
    });
    render(<SuggestFix questionId="q-1" />);

    fireEvent.click(screen.getByRole("button", { name: /Предложить исправление/i }));
    fireEvent.change(screen.getByLabelText("Правильное значение"), {
      target: { value: "Значение" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Отправить" }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText(/Исправление отправлено/)).toBeNull();
    expect(screen.getByRole("heading", { name: "Предложить исправление" })).toBeInTheDocument();
  });
});
