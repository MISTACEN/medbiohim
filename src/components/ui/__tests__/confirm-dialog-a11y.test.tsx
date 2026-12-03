import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * B-222 (подтверждение): `ConfirmDialog` фокусировал кнопку подтверждения
 * через `setTimeout`, но окно не запирало Tab и не возвращало фокус.
 * Теперь и то и другое делает `useDialogA11y` внутри `Modal`.
 */

import { useConfirm } from "../ConfirmDialog";

function Host() {
  const { confirm, dialog } = useConfirm();
  return (
    <>
      <button
        type="button"
        onClick={() => void confirm({ title: "Архивировать объявление?", confirmLabel: "Архивировать" })}
      >
        Удалить
      </button>
      {dialog}
    </>
  );
}

describe("ConfirmDialog: фокус", () => {
  it("открывается с фокусом на подтверждении и возвращает его на триггер по Escape", async () => {
    render(<Host />);
    const trigger = screen.getByRole("button", { name: "Удалить" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Архивировать" })));

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });
});
