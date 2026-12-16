import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useActionFlow, type ActionFlowSpec } from "../ActionFlow";

/**
 * У-200: единый сценарий действия. Необратимое — диалог, потом спиннер и
 * результат; ошибка даёт «Повторить»; обратимое — сразу и с undo-тостом.
 */

function Host({ spec }: { spec: ActionFlowSpec }) {
  const flow = useActionFlow();
  return (
    <>
      <button type="button" onClick={() => void flow.run(spec)}>
        Запустить
      </button>
      {flow.feedback}
      {flow.dialog}
      {flow.toast}
    </>
  );
}

describe("useActionFlow (У-200)", () => {
  it("необратимое: без подтверждения задача не запускается, «Отмена» ничего не меняет", async () => {
    const task = vi.fn().mockResolvedValue(undefined);
    render(
      <Host
        spec={{
          task,
          confirm: {
            title: "Удалить лекцию «Нервная система»?",
            confirmLabel: "Удалить",
            destructive: true,
          },
          loading: "Удаляю…",
          success: "Лекция удалена",
          error: "Не удалось удалить",
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Запустить" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Удалить лекцию «Нервная система»?")).toBeInTheDocument();
    expect(task).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Отмена" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(task).not.toHaveBeenCalled();
    expect(screen.queryByText("Лекция удалена")).toBeNull();
  });

  it("после подтверждения: задача выполняется, показывается успех", async () => {
    const task = vi.fn().mockResolvedValue("ok");
    render(
      <Host
        spec={{
          task,
          confirm: { title: "Удалить лекцию «Нервная система»?", confirmLabel: "Удалить", destructive: true },
          loading: "Удаляю…",
          success: "Лекция удалена",
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Запустить" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Удалить" }));

    await waitFor(() => expect(task).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText("Лекция удалена")).toBeInTheDocument());
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
  });

  it("ошибка: role=alert с текстом ошибки, «Повторить» запускает тот же сценарий заново", async () => {
    const task = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce("ok");
    render(
      <Host
        spec={{
          task,
          loading: "Отправляю…",
          success: "Отправлено",
          error: "Не удалось отправить",
          nextLabel: "Повторить",
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Запустить" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Не удалось отправить"));

    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    await waitFor(() => expect(task).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByText("Отправлено")).toBeInTheDocument());
  });

  it("обратимое: без диалога, но с undo-тостом; «Отменить» зовёт onUndo", async () => {
    const task = vi.fn().mockResolvedValue(undefined);
    const onUndo = vi.fn();
    render(
      <Host
        spec={{
          task,
          undo: { onUndo, message: "Сообщение отправлено" },
          loading: "Отправляю…",
          success: "Отправлено",
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Запустить" }));
    await waitFor(() => expect(task).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(screen.getByText("Сообщение отправлено")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Отменить" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Сообщение отправлено")).toBeNull();
  });
});
